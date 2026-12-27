import {
  loadRunSpaceConcerns,
  spaceConcernRequiresHigherRunGoal,
} from '@/utils/spaceQualityConcern';
import { qualityGoalLabel, type QualityGoal } from '@/utils/qualityGoal';

export async function assertRunGoalMeetsSpaceConcerns(
  projectRunId: string,
  nextGoal: QualityGoal,
): Promise<void> {
  const spaces = await loadRunSpaceConcerns(projectRunId);
  const required = spaceConcernRequiresHigherRunGoal(nextGoal, spaces);
  if (required) {
    throw new Error(
      `A space asks for ${qualityGoalLabel(required)}. Raise the run quality goal to ${qualityGoalLabel(required)}.`,
    );
  }
}
