import { isStepCompleted } from '@/utils/projectUtils';

export type StageProgress = {
  phaseName: string;
  operationName: string;
  phaseCompleted: number;
  phaseTotal: number;
  operationCompleted: number;
  operationTotal: number;
};

interface StageStep {
  id: string;
  spaceId?: string;
  phaseName?: string;
  operationName?: string;
}

/**
 * Counts for the phase and operation on screen, from the steps the homeowner can open.
 * A step repeated in several rooms counts once per room.
 */
export function stageProgressForStep(
  steps: StageStep[],
  currentStep: StageStep | null | undefined,
  completedSteps: Set<string>,
): StageProgress | null {
  if (!currentStep?.phaseName || !currentStep.operationName) return null;

  const phaseSteps = steps.filter((step) => step.phaseName === currentStep.phaseName);
  const operationSteps = phaseSteps.filter(
    (step) => step.operationName === currentStep.operationName,
  );
  const completedCount = (list: StageStep[]) =>
    list.filter((step) => isStepCompleted(completedSteps, step.id, step.spaceId)).length;

  return {
    phaseName: currentStep.phaseName,
    operationName: currentStep.operationName,
    phaseCompleted: completedCount(phaseSteps),
    phaseTotal: phaseSteps.length,
    operationCompleted: completedCount(operationSteps),
    operationTotal: operationSteps.length,
  };
}
