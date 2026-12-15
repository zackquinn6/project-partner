import type { Phase, WorkflowStep } from '@/interfaces/Project';
import type { PlanningToolId } from '@/components/KickoffSteps/ProjectToolsStep';

const STANDARD_PHASE_IDS = {
  planning: 'planning-phase',
} as const;

const PLANNING_COMPLETION_STEP_IDS = new Set(['final-planning-step-1']);
const PLANNING_COMPLETION_OUTPUT_IDS = new Set(['final-planning-output']);
const PLANNING_COMPLETION_STEP_LABELS = new Set([
  'build your plan',
  'finalize project plan',
]);

/** Native app action keys used to match workflow steps to Planning Studio tools. */
const TOOL_TO_BUTTON_ACTIONS: Record<PlanningToolId, readonly string[]> = {
  scope: ['project-customizer'],
  assumptions: [],
  schedule: ['project-scheduler'],
  communication_plan: ['communication-plan'],
  risk: ['risk-management', 'risk-focus'],
  budget: ['project-budgeting'],
  shopping_list: ['shopping-checklist'],
  tool_rentals: ['tool-access'],
  quality_control: [],
  expert_support: [],
  waste_removal: [],
};

/** Standard output ids that indicate a step is covered by a planning tool. */
const TOOL_TO_OUTPUT_IDS: Record<PlanningToolId, readonly string[]> = {
  scope: ['scope-output', 'customizer-output'],
  assumptions: [],
  schedule: ['scheduling-output'],
  communication_plan: [],
  risk: [],
  budget: [],
  shopping_list: ['checklist-output'],
  tool_rentals: [],
  quality_control: [],
  expert_support: [],
  waste_removal: [],
};

function stepReferencesAction(
  step: Pick<WorkflowStep, 'content' | 'apps'>,
  action: string
): boolean {
  if (step.apps?.some((a) => a.actionKey === action)) return true;
  const content = step.content;
  if (Array.isArray(content)) {
    return content.some(
      (c) => typeof c === 'object' && c !== null && (c as { buttonAction?: string }).buttonAction === action
    );
  }
  return false;
}

function stepMatchesTool(step: WorkflowStep, tool: PlanningToolId): boolean {
  const outputHints = TOOL_TO_OUTPUT_IDS[tool];
  if (
    outputHints.length > 0 &&
    step.outputs?.some((o) => (outputHints as readonly string[]).includes(o.id))
  ) {
    return true;
  }
  const actions = TOOL_TO_BUTTON_ACTIONS[tool];
  if (actions.length === 0) return false;
  return actions.some((a) => stepReferencesAction(step, a));
}

function isPlanningCompletionStep(step: WorkflowStep): boolean {
  if (PLANNING_COMPLETION_STEP_IDS.has(step.id)) {
    return true;
  }

  const normalizedStepName = step.step?.trim().toLowerCase();
  if (normalizedStepName && PLANNING_COMPLETION_STEP_LABELS.has(normalizedStepName)) {
    return true;
  }

  return step.outputs?.some((output) => PLANNING_COMPLETION_OUTPUT_IDS.has(output.id)) ?? false;
}

/**
 * Finds workflow steps in the project run snapshot that correspond to tools
 * the user finished in Planning Studio, so they can be marked
 * complete with outputs checked.
 */
function matchedToResult(matched: Map<string, Set<string>>): {
  stepIds: string[];
  outputEntries: { stepId: string; outputIds: string[] }[];
} {
  const stepIds = [...matched.keys()];
  const outputEntries = stepIds.map((stepId) => ({
    stepId,
    outputIds: [...(matched.get(stepId) || [])],
  }));
  return { stepIds, outputEntries };
}

export function collectPlanningWizardWorkflowCompletion(
  phases: Phase[] | undefined | null,
  selectedTools: PlanningToolId[]
): { stepIds: string[]; outputEntries: { stepId: string; outputIds: string[] }[] } {
  if (!phases?.length) {
    return { stepIds: [], outputEntries: [] };
  }

  const toolSet = new Set(selectedTools);
  const matched = new Map<string, Set<string>>();
  const planningPhase = phases.find((phase) => phase?.id === STANDARD_PHASE_IDS.planning);

  // Planning-completion steps (e.g. "Build your plan"): scan every phase so "Start project"
  // still completes planning when the planning phase id is not the standard `planning-phase`.
  for (const phase of phases) {
    for (const op of phase.operations || []) {
      for (const step of op.steps || []) {
        if (!step?.id) continue;
        if (isPlanningCompletionStep(step)) {
          matched.set(step.id, new Set((step.outputs || []).map((output) => output.id)));
        }
      }
    }
  }

  if (toolSet.size === 0 || !planningPhase) {
    return matchedToResult(matched);
  }

  for (const op of planningPhase.operations || []) {
    for (const step of op.steps || []) {
      if (!step?.id || isPlanningCompletionStep(step)) {
        continue;
      }

      for (const tool of toolSet) {
        if (!stepMatchesTool(step, tool)) {
          continue;
        }

        if (!matched.has(step.id)) {
          matched.set(step.id, new Set());
        }

        const outSet = matched.get(step.id)!;
        for (const o of step.outputs || []) {
          outSet.add(o.id);
        }
        break;
      }
    }
  }

  return matchedToResult(matched);
}
