/**
 * Execution learning is on for any catalog-backed project run (has a template project id).
 * Not family-gated - Project Management owns actuarial / duration learning for all projects.
 */

import type { Project } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';

/** True when schedule blend, actuals, SoK, and learning proposals should run. */
export function isExecutionLearningEnabled(
  run: Pick<ProjectRun, 'projectId'> | null | undefined,
  catalogProject?: Pick<Project, 'id'> | null
): boolean {
  const templateId = run?.projectId || catalogProject?.id;
  return typeof templateId === 'string' && templateId.trim().length > 0;
}

/** Catalog/template projects always participate in learning infrastructure. */
export function isExecutionLearningProject(project: Pick<Project, 'id'> | null | undefined): boolean {
  return typeof project?.id === 'string' && project.id.trim().length > 0;
}
