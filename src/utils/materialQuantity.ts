/**
 * Material quantity math for shopping and budget lines.
 * Coverage, waste, and pack size come from stored material data. Missing values
 * stay missing: quantities are not invented from text, names, or default rates.
 */

export type MaterialRiskLevel = 'basics-only' | 'balanced' | 'contingency-on-everything';

export type MaterialMeasurementData = {
  unit: string | null;
  /** Scope units covered by one library sales unit. Null when the item does not scale. */
  coveragePerUnit: number | null;
  /** Sizing key that coverage applies to, matching project_run_spaces.sizing_by_unit. */
  coverageUnit: string | null;
  /** Waste fraction 0-1 stored on the material. Null when the item has no waste allowance. */
  wasteFactor: number | null;
  /** Sales units per package. Null when the sales unit is already the purchase unit. */
  packSize: number | null;
};

export type ComputedMaterialQuantity = {
  /** Sum of authored line quantities before scope. */
  baseQuantity: number | null;
  /** Amount in the material's own unit before package rounding. */
  neededQuantity: number;
  /** Packages or sales units to buy. */
  buyQuantity: number;
  packSize: number | null;
  wasteFactor: number | null;
  scopeAmount: number | null;
  coverageUnit: string | null;
  /** Null when the quantity is just the number the plan states. */
  explanation: string | null;
};

function positiveOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  return null;
}

function normalizeCoverageUnit(unit: string): string {
  const trimmed = unit.trim();
  return trimmed.startsWith('per ') ? trimmed.slice(4).trim() : trimmed;
}

function measurementForCoverageUnit(
  sizingByUnit: Record<string, number>,
  coverageUnit: string
): number | null {
  const direct = sizingByUnit[coverageUnit];
  if (typeof direct === 'number' && Number.isFinite(direct) && direct > 0) return direct;
  const wanted = normalizeCoverageUnit(coverageUnit);
  const matches = Object.entries(sizingByUnit).filter(
    ([unit, value]) =>
      normalizeCoverageUnit(unit) === wanted && typeof value === 'number' && Number.isFinite(value) && value > 0
  );
  if (matches.length === 1) return matches[0][1];
  if (matches.length > 1) {
    throw new Error(`Measurement "${coverageUnit}" is stored under more than one unit key.`);
  }
  return null;
}

function wasteOrNull(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return value > 1 ? value / 100 : value;
}

/**
 * Project scope scale relative to template typical size.
 * Used by authored template budget lines. Shopping quantities use stored measurements.
 */
export function resolveScopeScale(params: {
  initialSizing?: string | number | null;
  typicalProjectSize?: number | string | null;
  spaceSizingTotal?: number | null;
}): number {
  const typical =
    typeof params.typicalProjectSize === 'number' && params.typicalProjectSize > 0
      ? params.typicalProjectSize
      : typeof params.typicalProjectSize === 'string'
        ? Number.parseFloat(params.typicalProjectSize)
        : NaN;
  const fromSpaces =
    typeof params.spaceSizingTotal === 'number' && params.spaceSizingTotal > 0 ? params.spaceSizingTotal : NaN;
  const fromInitial =
    typeof params.initialSizing === 'number'
      ? params.initialSizing
      : typeof params.initialSizing === 'string'
        ? Number.parseFloat(params.initialSizing)
        : NaN;
  const scope = Number.isFinite(fromSpaces) ? fromSpaces : fromInitial;
  if (!Number.isFinite(scope) || scope <= 0 || !Number.isFinite(typical) || typical <= 0) {
    throw new Error('Project size and typical size are required to scale template quantities.');
  }
  return scope / typical;
}

export function isMaterialRiskLevel(value: unknown): value is MaterialRiskLevel {
  return value === 'basics-only' || value === 'balanced' || value === 'contingency-on-everything';
}

/**
 * Waste used for a scalable material. Only a stored library or step waste applies.
 * Missing waste means no waste allowance, not a risk-level substitute.
 */
export function wasteFactorForMaterial(materialWaste: number | null): number | null {
  return wasteOrNull(materialWaste);
}

/** Waste for template budget lines that store a material waste. */
export function wasteFactorForRisk(
  risk: MaterialRiskLevel | string | null | undefined,
  materialWaste?: number | string | null,
): number {
  void risk;
  const explicit =
    typeof materialWaste === 'number'
      ? wasteOrNull(materialWaste)
      : typeof materialWaste === 'string' && materialWaste.trim()
        ? wasteOrNull(Number.parseFloat(materialWaste))
        : null;
  if (explicit != null) return explicit;
  throw new Error('Waste factor needs a stored material waste.');
}

export function computeMaterialQuantity(params: {
  materialName: string;
  lineQuantities: Array<number | null>;
  material: MaterialMeasurementData;
  materialRiskLevel: MaterialRiskLevel | null;
  sizingByUnit: Record<string, number>;
}): ComputedMaterialQuantity {
  const coverage = positiveOrNull(params.material.coveragePerUnit);
  const packSize = positiveOrNull(params.material.packSize);
  const coverageUnit =
    typeof params.material.coverageUnit === 'string' && params.material.coverageUnit.trim()
      ? params.material.coverageUnit
      : null;

  let needed: number;
  let baseQuantity: number | null = null;
  let scopeAmount: number | null = null;
  let wasteFactor: number | null = null;

  if (coverage != null) {
    if (!coverageUnit) {
      throw new Error(`Coverage unit is missing for ${params.materialName}.`);
    }
    const measured = measurementForCoverageUnit(params.sizingByUnit, coverageUnit);
    if (measured == null) {
      throw new Error(`Measurement "${coverageUnit}" is missing for ${params.materialName}.`);
    }
    scopeAmount = measured;
    const storedWaste = wasteFactorForMaterial(params.material.wasteFactor);
    wasteFactor = storedWaste;
    needed = storedWaste != null ? (scopeAmount / coverage) * (1 + storedWaste) : scopeAmount / coverage;
  } else {
    if (params.lineQuantities.length === 0) {
      throw new Error(`No quantities were recorded for ${params.materialName}.`);
    }
    let sum = 0;
    for (const quantity of params.lineQuantities) {
      if (quantity == null || !Number.isFinite(quantity) || quantity <= 0) {
        throw new Error(`Quantity is missing for ${params.materialName}.`);
      }
      sum += quantity;
    }
    baseQuantity = sum;
    needed = sum;
  }

  const buyQuantity = packSize != null ? Math.ceil(needed / packSize) : needed;
  if (buyQuantity <= 0) {
    throw new Error(`Calculated quantity for ${params.materialName} is not positive.`);
  }

  const parts: string[] = [];
  if (scopeAmount != null) parts.push(`${scopeAmount} ${coverageUnit} to cover, ${coverage} ${coverageUnit} each`);
  if (wasteFactor != null) parts.push(`${Math.round(wasteFactor * 100)}% extra for waste`);
  if (packSize != null && packSize > 1) {
    if (scopeAmount == null) parts.push(`${needed} needed`);
    parts.push(`sold in packs of ${packSize}`);
  }
  const explanation = parts.length > 0 ? parts.join(', ') : null;

  return {
    baseQuantity,
    neededQuantity: needed,
    buyQuantity,
    packSize,
    wasteFactor,
    scopeAmount,
    coverageUnit,
    explanation,
  };
}

/** @deprecated Use computeMaterialQuantity. Kept so older imports fail loudly if still called. */
export function computeMaterialBuyQuantity(): never {
  throw new Error('computeMaterialBuyQuantity was replaced by computeMaterialQuantity.');
}

export function addMaterialOccurrence(): never {
  throw new Error('addMaterialOccurrence was replaced by aggregated shopping quantities.');
}

export function parsePackSizeFromUnitSize(): never {
  throw new Error('Pack size must come from stored material data, not unit text.');
}
