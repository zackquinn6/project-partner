import { supabase } from '@/integrations/supabase/client';
import type { Material, Phase, Tool, WorkflowStep } from '@/interfaces/Project';
import {
  getOperationMinQualityGoal,
  getStepMinQualityGoal,
  meetsMinQualityGoal,
  qualityGoalBelow,
  type QualityGoal,
} from '@/utils/qualityGoal';

export type QualityRungCost = {
  hours: number;
  dollars: number | null;
  dollarsError: string | null;
  extraStepTitles: string[];
  skillLevels: string[];
  difficultyNotes: string[];
};

type StepWithScale = WorkflowStep & {
  stepType?: string;
  timeEstimateMedium?: number;
};

function isScaledStep(step: StepWithScale): boolean {
  const type = step.stepType || (step as { step_type?: string }).step_type;
  return type === 'scaled' || type === 'quality_control_scaled';
}

function mediumHours(step: StepWithScale): number {
  const fromNested = step.timeEstimation?.variableTime?.medium;
  if (typeof fromNested === 'number' && Number.isFinite(fromNested)) return fromNested;
  const fromFlat = step.timeEstimateMedium;
  if (typeof fromFlat === 'number' && Number.isFinite(fromFlat)) return fromFlat;
  const fromSnake = (step as { time_estimate_med?: number | null }).time_estimate_med;
  if (typeof fromSnake === 'number' && Number.isFinite(fromSnake)) return fromSnake;
  throw new Error(
    `Time estimate is missing on extra step "${step.step || step.stepTitle || step.id}".`,
  );
}

export function gatedStepsBetween(
  phases: Phase[] | null | undefined,
  lower: QualityGoal,
  higher: QualityGoal,
): StepWithScale[] {
  if (!phases?.length) return [];
  const steps: StepWithScale[] = [];
  for (const phase of phases) {
    for (const op of phase.operations || []) {
      const opMin = getOperationMinQualityGoal(op);
      const opNewlyIncluded =
        !meetsMinQualityGoal(lower, opMin) && meetsMinQualityGoal(higher, opMin);
      for (const step of op.steps || []) {
        const min = getStepMinQualityGoal(step);
        const stepNewlyIncluded =
          !meetsMinQualityGoal(lower, min) && meetsMinQualityGoal(higher, min);
        if (opNewlyIncluded || stepNewlyIncluded) {
          steps.push(step);
        }
      }
    }
  }
  return steps;
}

function materialLibraryId(material: Material): string | null {
  if (typeof material.library_id === 'string' && material.library_id.trim()) {
    return material.library_id.trim();
  }
  return null;
}

function materialQuantity(material: Material, stepTitle: string): number {
  if (typeof material.quantity === 'number' && Number.isFinite(material.quantity) && material.quantity > 0) {
    return material.quantity;
  }
  throw new Error(
    `Quantity is missing for material "${material.name}" on extra step "${stepTitle}".`,
  );
}

export async function loadRunScaleTotal(projectRunId: string): Promise<number> {
  const { data, error } = await supabase
    .from('project_run_spaces')
    .select('scale_value')
    .eq('project_run_id', projectRunId);
  if (error) throw error;
  if (!data?.length) {
    throw new Error('This run has no spaces, so scaled extra-step hours cannot be computed.');
  }
  let total = 0;
  for (const row of data) {
    if (typeof row.scale_value !== 'number' || !Number.isFinite(row.scale_value)) {
      throw new Error('A run space is missing scale, so extra-step hours cannot be computed.');
    }
    total += row.scale_value;
  }
  if (total <= 0) {
    throw new Error('Run space scale is not positive, so extra-step hours cannot be computed.');
  }
  return total;
}

export async function computeQualityRungCost(params: {
  phases: Phase[] | null | undefined;
  draftGoal: QualityGoal;
  projectRunId?: string | null;
  userId?: string | null;
}): Promise<QualityRungCost | null> {
  const lower = qualityGoalBelow(params.draftGoal);
  if (!lower) return null;

  const extraSteps = gatedStepsBetween(params.phases, lower, params.draftGoal);
  if (extraSteps.length === 0) {
    return {
      hours: 0,
      dollars: 0,
      dollarsError: null,
      extraStepTitles: [],
      skillLevels: [],
      difficultyNotes: [],
    };
  }

  const needsScale = extraSteps.some((step) => isScaledStep(step));
  let scaleTotal = 1;
  if (needsScale) {
    if (!params.projectRunId) {
      throw new Error('Scaled extra steps need a project run to compute hours.');
    }
    scaleTotal = await loadRunScaleTotal(params.projectRunId);
  }

  let hours = 0;
  const skillLevels: string[] = [];
  for (const step of extraSteps) {
    const medium = mediumHours(step);
    hours += isScaledStep(step) ? medium * scaleTotal : medium;
    if (step.skillLevel) skillLevels.push(step.skillLevel);
  }

  const libraryIds = new Set<string>();
  for (const step of extraSteps) {
    const title = step.step || step.stepTitle || step.id;
    for (const material of step.materials || []) {
      const id = materialLibraryId(material);
      if (!id) {
        throw new Error(
          `Material "${material.name}" on extra step "${title}" has no library id, so cost cannot be computed.`,
        );
      }
      materialQuantity(material, title);
      libraryIds.add(id);
    }
  }

  let dollars: number | null = 0;
  let dollarsError: string | null = null;
  try {
    if (libraryIds.size > 0) {
      const { data, error } = await supabase
        .from('materials')
        .select('id, name, avg_cost_per_unit')
        .in('id', [...libraryIds]);
      if (error) throw new Error(error.message);
      const costById = new Map(
        (data || []).map((row) => [row.id, row] as const),
      );
      for (const step of extraSteps) {
        const title = step.step || step.stepTitle || step.id;
        for (const material of step.materials || []) {
          const id = materialLibraryId(material);
          if (!id) continue;
          const row = costById.get(id);
          if (!row) {
            throw new Error(
              `Library material for "${material.name}" on extra step "${title}" was not found.`,
            );
          }
          if (typeof row.avg_cost_per_unit !== 'number' || !Number.isFinite(row.avg_cost_per_unit)) {
            throw new Error(
              `Price is missing for material "${row.name}" on extra step "${title}".`,
            );
          }
          dollars += materialQuantity(material, title) * row.avg_cost_per_unit;
        }
      }
    }
  } catch (e) {
    dollars = null;
    dollarsError =
      e instanceof Error ? e.message : 'Extra material cost could not be computed.';
  }

  const difficultyNotes: string[] = [];
  const stepIds = extraSteps.map((s) => s.id);
  const { data: skillRows, error: skillError } = await supabase
    .from('operation_step_skills')
    .select('operation_step_id, skill_id, minimum_proficiency_hint')
    .in('operation_step_id', stepIds);
  if (skillError) throw skillError;

  if (skillRows?.length) {
    const skillIds = [...new Set(skillRows.map((r) => r.skill_id))];
    const { data: defs, error: defError } = await supabase
      .from('skill_definitions')
      .select('id, name')
      .in('id', skillIds);
    if (defError) throw defError;
    const nameById = new Map((defs || []).map((d) => [d.id, d.name]));

    let ratings = new Map<string, number>();
    if (params.userId) {
      const { data: ratingRows, error: ratingError } = await supabase
        .from('user_skill_ratings')
        .select('skill_id, proficiency')
        .eq('user_id', params.userId)
        .in('skill_id', skillIds);
      if (ratingError) throw ratingError;
      ratings = new Map((ratingRows || []).map((r) => [r.skill_id, r.proficiency]));
    }

    for (const row of skillRows) {
      const name = nameById.get(row.skill_id);
      if (!name) {
        throw new Error('A key skill on an extra quality step is missing its definition.');
      }
      const rating = ratings.get(row.skill_id);
      if (rating == null) {
        difficultyNotes.push(`${name}: no rating recorded yet`);
      } else if (
        typeof row.minimum_proficiency_hint === 'number' &&
        rating < row.minimum_proficiency_hint
      ) {
        difficultyNotes.push(`${name}: rated ${rating}, extra steps ask for ${row.minimum_proficiency_hint}`);
      } else {
        difficultyNotes.push(`${name}: rated ${rating}`);
      }
    }
  } else {
    const uniqueSkills = [...new Set(skillLevels)];
    if (uniqueSkills.length === 0) {
      throw new Error('Extra quality steps have no skill level, so difficulty cannot be shown.');
    }
    difficultyNotes.push(`Extra steps are sized for ${uniqueSkills.join(', ')} work.`);
  }

  const extraTools: Tool[] = extraSteps.flatMap((s) => s.tools || []);
  if (extraTools.length > 0) {
    difficultyNotes.push(
      `Extra tools: ${[...new Set(extraTools.map((t) => t.name).filter(Boolean))].join(', ')}`,
    );
  }

  return {
    hours,
    dollars,
    dollarsError,
    extraStepTitles: extraSteps.map((s) => s.step || s.stepTitle || s.id),
    skillLevels: [...new Set(skillLevels)],
    difficultyNotes,
  };
}
