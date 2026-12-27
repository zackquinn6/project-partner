import { supabase } from '@/integrations/supabase/client';
import {
  isQualityGoal,
  qualityGoalRank,
  type QualityGoal,
} from '@/utils/qualityGoal';

export type RunSpaceConcern = {
  id: string;
  space_name: string;
  quality_concern: QualityGoal | null;
};

export async function loadRunSpaceConcerns(
  projectRunId: string,
): Promise<RunSpaceConcern[]> {
  const { data, error } = await supabase
    .from('project_run_spaces')
    .select('id, space_name, quality_concern')
    .eq('project_run_id', projectRunId)
    .order('space_name', { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return (data || []).map((row) => ({
    id: row.id,
    space_name: row.space_name,
    quality_concern: isQualityGoal(row.quality_concern) ? row.quality_concern : null,
  }));
}

export async function saveSpaceQualityConcern(
  spaceId: string,
  concern: QualityGoal,
): Promise<void> {
  const { error } = await supabase
    .from('project_run_spaces')
    .update({ quality_concern: concern })
    .eq('id', spaceId);
  if (error) {
    throw new Error(error.message);
  }
}

export function acceptanceGoalForSpace(
  runGoal: QualityGoal,
  spaceConcern: QualityGoal | null | undefined,
): QualityGoal {
  if (!spaceConcern || !isQualityGoal(spaceConcern)) return runGoal;
  if (qualityGoalRank(spaceConcern) > qualityGoalRank(runGoal)) return runGoal;
  return spaceConcern;
}

export function spaceConcernRequiresHigherRunGoal(
  runGoal: QualityGoal,
  spaces: RunSpaceConcern[],
): QualityGoal | null {
  let highest: QualityGoal | null = null;
  for (const space of spaces) {
    if (!space.quality_concern) continue;
    if (qualityGoalRank(space.quality_concern) > qualityGoalRank(runGoal)) {
      if (!highest || qualityGoalRank(space.quality_concern) > qualityGoalRank(highest)) {
        highest = space.quality_concern;
      }
    }
  }
  return highest;
}
