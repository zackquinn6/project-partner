import type { Operation, Phase, WorkflowStep } from '@/interfaces/Project';

/** One step of a phase the user created on a run. */
export interface CustomWorkRow {
  phase: Phase;
  operation: Operation;
  step: WorkflowStep;
}

export interface CustomWorkEntry {
  phase: string;
  operation: string;
  step: string;
  hours: number | null;
}

export type CustomWorkChange = Partial<CustomWorkEntry>;

export function customWorkRows(phases: readonly Phase[]): CustomWorkRow[] {
  return phases
    .filter((phase) => phase.isCustom === true)
    .flatMap((phase) =>
      phase.operations.flatMap((operation) =>
        operation.steps.map((step) => ({ phase, operation, step }))
      )
    );
}

export function customWorkRowId(row: CustomWorkRow): string {
  return `${row.phase.id}:${row.operation.id}:${row.step.id}`;
}

/** Hours the user entered for a custom step. Custom work has one figure, so every pace uses it. */
export function customStepHours(step: WorkflowStep): number | null {
  return step.timeEstimation?.variableTime?.medium ?? null;
}

function withHours(step: WorkflowStep, hours: number | null): WorkflowStep {
  const { timeEstimation: _previous, ...rest } = step;
  if (hours == null) return rest;
  return { ...rest, timeEstimation: { variableTime: { low: hours, medium: hours, high: hours } } };
}

function createCustomStep(entry: CustomWorkEntry): WorkflowStep {
  const step: WorkflowStep = {
    id: crypto.randomUUID(),
    step: entry.step,
    description: '',
    contentType: 'text',
    content: '',
    materials: [],
    tools: [],
    outputs: [],
  };
  return withHours(step, entry.hours);
}

function createOperation(name: string): Operation {
  return { id: crypto.randomUUID(), name, description: '', steps: [] };
}

export function createCustomPhase(name: string, description: string): Phase {
  return { id: crypto.randomUUID(), name, description, operations: [], isCustom: true };
}

/** The workflow finds a step's phase by name, so custom work cannot reuse a built-in phase name. */
function assertPhaseNameIsFree(phases: readonly Phase[], name: string) {
  if (phases.some((phase) => phase.isCustom !== true && phase.name === name)) {
    throw new Error(`"${name}" is a built-in phase. Use a different phase name for custom work.`);
  }
}

/** Add a step under the named custom phase and operation, creating either when it is new. */
function placeStep(
  phases: readonly Phase[],
  step: WorkflowStep,
  phaseName: string,
  operationName: string,
  source?: CustomWorkRow
): Phase[] {
  assertPhaseNameIsFree(phases, phaseName);
  const next = [...phases];
  let phaseIndex = next.findIndex((phase) => phase.isCustom === true && phase.name === phaseName);
  if (phaseIndex < 0) {
    const created = source
      ? { ...source.phase, id: crypto.randomUUID(), name: phaseName, operations: [] }
      : createCustomPhase(phaseName, '');
    phaseIndex = source ? next.findIndex((phase) => phase.id === source.phase.id) + 1 : next.length;
    next.splice(phaseIndex, 0, created);
  }

  const operations = [...next[phaseIndex].operations];
  let operationIndex = operations.findIndex((operation) => operation.name === operationName);
  if (operationIndex < 0) {
    operationIndex = operations.length;
    operations.push(createOperation(operationName));
  }
  const placed = { ...step, phaseName, operationName };
  operations[operationIndex] = {
    ...operations[operationIndex],
    steps: [...operations[operationIndex].steps, placed],
  };
  next[phaseIndex] = { ...next[phaseIndex], operations };
  return next;
}

export function addCustomWork(phases: readonly Phase[], entries: readonly CustomWorkEntry[]): Phase[] {
  return entries.reduce<Phase[]>(
    (current, entry) => placeStep(current, createCustomStep(entry), entry.phase, entry.operation),
    [...phases]
  );
}

/** Remove a step, along with its operation and phase when nothing is left in them. */
export function removeCustomWork(phases: readonly Phase[], row: CustomWorkRow): Phase[] {
  return phases.flatMap((phase) => {
    if (phase.id !== row.phase.id) return [phase];
    const operations = phase.operations.flatMap((operation) => {
      if (operation.id !== row.operation.id) return [operation];
      const steps = operation.steps.filter((step) => step.id !== row.step.id);
      return steps.length > 0 ? [{ ...operation, steps }] : [];
    });
    return operations.length > 0 ? [{ ...phase, operations }] : [];
  });
}

/** Change a step in place, or move it when its phase or operation name changes. */
export function editCustomWork(
  phases: readonly Phase[],
  row: CustomWorkRow,
  change: CustomWorkChange
): Phase[] {
  const saved = customWorkRows(phases).find((item) => customWorkRowId(item) === customWorkRowId(row));
  if (!saved) throw new Error(`"${row.step.step}" is no longer on this project.`);

  let step = saved.step;
  if (change.step !== undefined) step = { ...step, step: change.step };
  if (change.hours !== undefined) step = withHours(step, change.hours);

  const phaseName = change.phase ?? saved.phase.name;
  const operationName = change.operation ?? saved.operation.name;
  if (phaseName !== saved.phase.name || operationName !== saved.operation.name) {
    return removeCustomWork(placeStep(phases, step, phaseName, operationName, saved), saved);
  }

  return phases.map((phase) =>
    phase.id !== saved.phase.id
      ? phase
      : {
          ...phase,
          operations: phase.operations.map((operation) =>
            operation.id !== saved.operation.id
              ? operation
              : {
                  ...operation,
                  steps: operation.steps.map((item) => (item.id === saved.step.id ? step : item)),
                }
          ),
        }
  );
}
