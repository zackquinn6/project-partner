import type { Operation, Phase, WorkflowStep } from '@/interfaces/Project';

export interface ScopeDecisions {
  standardDecisions?: Record<string, string[]>;
  ifNecessaryWork?: Record<string, string[]>;
}

export interface ScopeMeasurement {
  unit: string;
  label: string;
  phases: Array<{ id: string; name: string }>;
}

export interface MeasurementSpace {
  id: string;
  space_name: string;
  scale_value?: number | null;
  scale_unit?: string | null;
  sizing_by_unit?: unknown;
}

export interface ScopeMeasurementTarget {
  spaceId: string | null;
  unit: string | null;
}

export interface MissingScopeMeasurement extends ScopeMeasurementTarget {
  spaceName: string | null;
  label: string;
}

export function normalizeMeasurementUnit(unit: string): string {
  const trimmed = unit.trim();
  const bare = trimmed.startsWith('per ') ? trimmed.slice(4).trim() : trimmed;
  if (bare === 'square foot') return 'square feet';
  if (bare === 'linear foot') return 'linear feet';
  return bare;
}

export function isScaledStep(step: Pick<WorkflowStep, 'stepType'>): boolean {
  return step.stepType === 'scaled' || step.stepType === 'quality_control_scaled';
}

export function phaseMeasurementUnit(phase: Phase, projectUnit: string | null | undefined): string | null {
  if (phase.isLinked) {
    if (!phase.sourceScalingUnit) {
      throw new Error(`Linked phase "${phase.name}" has no scaling unit`);
    }
    return normalizeMeasurementUnit(phase.sourceScalingUnit);
  }
  return projectUnit ? normalizeMeasurementUnit(projectUnit) : null;
}

export function selectSpaceOperations(
  phases: readonly Phase[],
  spaceDecisions: ScopeDecisions | undefined,
  projectDecisions?: ScopeDecisions
): Phase[] {
  return phases.map((phase) => {
    const standard: string[] = [];
    const optional: string[] = [];
    for (const decisions of [projectDecisions, spaceDecisions]) {
      if (!decisions) continue;
      if (decisions.standardDecisions?.[phase.id]) standard.push(...decisions.standardDecisions[phase.id]);
      if (decisions.ifNecessaryWork?.[phase.id]) optional.push(...decisions.ifNecessaryWork[phase.id]);
    }
    const selected = new Set(
      standard.map((choice) => {
        const parts = choice.split(':');
        return parts.length > 1 ? parts[1] : choice;
      })
    );
    const operations = (phase.operations || []).filter((op: Operation) => {
      if (op.flowType === 'alternate') return selected.has(op.id);
      if (op.flowType === 'if-necessary') return optional.includes(op.id);
      if (op.flowType === 'rework') return Boolean(op.reworkActivation);
      return true;
    });
    return { ...phase, operations };
  });
}

/** Derive one measurement per unit from phases whose operations are already selected. */
export function deriveScopeMeasurements(
  phases: readonly Phase[],
  projectUnit: string | null | undefined,
  labels: Readonly<Record<string, string>>
): ScopeMeasurement[] {
  const byUnit = new Map<string, ScopeMeasurement>();
  const primary = projectUnit ? normalizeMeasurementUnit(projectUnit) : null;

  for (const phase of phases) {
    if (phase.isStandard || !phase.operations || phase.operations.length === 0) continue;

    for (const op of phase.operations) {
      if (op.flowType === 'rework' && !op.reworkActivation) continue;
      const units = new Set<string>();
      const steps = op.steps || [];

      for (const step of steps) {
        if (!isScaledStep(step)) continue;
        const unit = step.scalingUnit
          ? normalizeMeasurementUnit(step.scalingUnit)
          : phaseMeasurementUnit(phase, projectUnit);
        if (!unit) throw new Error(`Operation "${op.name}" has scaled steps but no scaling unit`);
        units.add(unit);
      }

      // The project's own work is sized by the project measurement, including material quantities.
      if (!phase.isLinked && primary) units.add(primary);

      for (const unit of units) {
        let measurement = byUnit.get(unit);
        if (!measurement) {
          measurement = { unit, label: phase.name, phases: [] };
          byUnit.set(unit, measurement);
        }
        if (!measurement.phases.some((p) => p.id === phase.id)) {
          measurement.phases.push({ id: phase.id, name: phase.name });
        }
      }
    }
  }

  for (const measurement of byUnit.values()) {
    const authored = measurement.phases
      .map((p) => labels[p.id])
      .filter((label): label is string => typeof label === 'string' && label.trim() !== '');
    if (authored.length > 0) {
      measurement.label = Array.from(new Set(authored)).join(' / ');
    } else {
      measurement.label = measurement.phases.map((p) => p.name).join(', ');
    }
  }

  const result = Array.from(byUnit.values());
  return result.sort((a, b) => Number(b.unit === primary) - Number(a.unit === primary));
}

export function sizingRecord(raw: unknown): Record<string, number> {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Space measurements are stored in an invalid format');
  }
  return { ...(raw as Record<string, number>) };
}

function positiveMeasurement(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function readSpaceMeasurement(space: MeasurementSpace, unit: string): number | null {
  const normalized = normalizeMeasurementUnit(unit);
  const sizing = sizingRecord(space.sizing_by_unit);
  const keys = Object.keys(sizing).filter((key) => normalizeMeasurementUnit(key) === normalized);
  if (keys.length > 0) {
    const canonical = `per ${normalized}`;
    const key = keys.includes(canonical) ? canonical : keys[0];
    return positiveMeasurement(sizing[key]);
  }
  if (space.scale_unit && normalizeMeasurementUnit(space.scale_unit) === normalized) {
    return positiveMeasurement(space.scale_value);
  }
  return null;
}

export function findMissingScopeMeasurements(
  spaces: readonly MeasurementSpace[],
  measurementsForSpace: (spaceId: string) => readonly ScopeMeasurement[]
): MissingScopeMeasurement[] {
  const missing: MissingScopeMeasurement[] = [];
  if (spaces.length === 0) {
    for (const m of measurementsForSpace('')) {
      missing.push({ spaceId: null, unit: m.unit, spaceName: null, label: m.label });
    }
    return missing;
  }
  for (const space of spaces) {
    for (const m of measurementsForSpace(space.id)) {
      if (readSpaceMeasurement(space, m.unit) === null) {
        missing.push({
          spaceId: space.id,
          unit: m.unit,
          spaceName: space.space_name,
          label: m.label,
        });
      }
    }
  }
  return missing;
}

/** Measurements for a saved run, honoring the choices stored for each space. */
export function savedRunScopeMeasurements(
  phases: readonly Phase[],
  projectUnit: string | null | undefined,
  customization: Record<string, unknown>,
  spaceId: string,
  labels: Readonly<Record<string, string>>
): ScopeMeasurement[] {
  const spaceDecisions = customization.spaceDecisions as
    | Record<string, ScopeDecisions>
    | undefined;
  const hasDecisions =
    spaceDecisions !== undefined ||
    customization.standardDecisions !== undefined ||
    customization.ifNecessaryWork !== undefined;
  const selected = hasDecisions
    ? selectSpaceOperations(phases, spaceDecisions?.[spaceId], {
        standardDecisions: customization.standardDecisions as Record<string, string[]> | undefined,
        ifNecessaryWork: customization.ifNecessaryWork as Record<string, string[]> | undefined,
      })
    : phases;
  return deriveScopeMeasurements(selected, projectUnit, labels);
}

export function scopeMeasurementInputId(spaceId: string, unit: string): string {
  return `scope-measurement-${spaceId}-${normalizeMeasurementUnit(unit).replace(/[^a-zA-Z0-9]+/g, '-')}`;
}

export function totalSpaceMeasurement(spaces: readonly MeasurementSpace[], unit: string): number | null {
  if (spaces.length === 0) return null;
  let total = 0;
  for (const space of spaces) {
    const value = readSpaceMeasurement(space, unit);
    if (value === null) return null;
    total += value;
  }
  return total;
}
