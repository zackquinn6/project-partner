import type { Phase } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { isStepCompleted } from '@/utils/projectUtils';
import {
  getOperationMinQualityGoal,
  isStepVisibleForQualityGoal,
  meetsMinQualityGoal,
  parseQualityGoalColumn,
} from '@/utils/qualityGoal';

export function findUnscheduledProjectSteps(
  phases: Phase[],
  run: Pick<ProjectRun, 'schedule_events' | 'completedSteps' | 'initial_quality_goal'>,
  spaces: Array<{ id: string; name: string }>
): Array<{ key: string; title: string }> {
  const eventIds = (run.schedule_events?.events ?? []).map((event) => event.id);
  const scheduled = new Set(eventIds);
  const completed = new Set(run.completedSteps);
  const qualityGoal = parseQualityGoalColumn(run.initial_quality_goal);
  const missing: Array<{ key: string; title: string }> = [];

  for (const phase of phases) {
    for (const operation of phase.operations ?? []) {
      const operationHasCompletedStep = (operation.steps ?? []).some((step) =>
        isStepCompleted(completed, step.id, spaces[0]?.id)
      );
      if (
        qualityGoal &&
        !operationHasCompletedStep &&
        !meetsMinQualityGoal(qualityGoal, getOperationMinQualityGoal(operation))
      ) {
        continue;
      }
      (operation.steps ?? []).forEach((step, index) => {
        if (qualityGoal && !isStepVisibleForQualityGoal(step, qualityGoal, completed)) return;
        const baseId = `${operation.id}-step-${index}`;
        const title = step.step;
        if (spaces.length > 1) {
          for (const space of spaces) {
            if (isStepCompleted(completed, step.id, space.id)) continue;
            const id = `${baseId}-space-${space.id}`;
            if (!scheduled.has(id) && !scheduled.has(baseId) && !scheduled.has(step.id)) {
              missing.push({ key: id, title: `${title} - ${space.name}` });
            }
          }
          return;
        }
        if (isStepCompleted(completed, step.id, spaces[0]?.id)) return;
        const found =
          scheduled.has(baseId) ||
          scheduled.has(step.id) ||
          eventIds.some((id) => id.startsWith(`${baseId}-space-`));
        if (!found) missing.push({ key: baseId, title });
      });
    }
  }
  return missing;
}
