import type { Phase, WorkflowStep } from '@/interfaces/Project';
import { isStepCompletedInRun } from '@/utils/progressCalculation';

export type StageProgress = {
  phaseName: string;
  operationName: string;
  phaseCompleted: number;
  phaseTotal: number;
  operationCompleted: number;
  operationTotal: number;
};

function stepDone(step: WorkflowStep, completed: Set<string>): boolean {
  return isStepCompletedInRun(step.id, completed);
}

export function stageProgressForStep(
  phases: Phase[] | null | undefined,
  currentStep: (WorkflowStep & { phaseName?: string; operationName?: string }) | null | undefined,
  completedStepIds: ReadonlySet<string> | readonly string[],
): StageProgress | null {
  if (!phases?.length || !currentStep) return null;
  const completed =
    completedStepIds instanceof Set ? completedStepIds : new Set(completedStepIds);

  const phase =
    phases.find((p) => p.name === currentStep.phaseName) ??
    phases.find((p) =>
      (p.operations || []).some((op) => (op.steps || []).some((s) => s.id === currentStep.id)),
    );
  if (!phase) return null;

  const operation =
    (phase.operations || []).find((op) => op.name === currentStep.operationName) ??
    (phase.operations || []).find((op) => (op.steps || []).some((s) => s.id === currentStep.id));
  if (!operation) return null;

  const phaseSteps = (phase.operations || []).flatMap((op) => op.steps || []);
  const opSteps = operation.steps || [];

  return {
    phaseName: phase.name,
    operationName: operation.name,
    phaseCompleted: phaseSteps.filter((s) => stepDone(s, completed)).length,
    phaseTotal: phaseSteps.length,
    operationCompleted: opSteps.filter((s) => stepDone(s, completed)).length,
    operationTotal: opSteps.length,
  };
}
