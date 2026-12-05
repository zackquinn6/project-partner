/**
 * Tile-first execution flywheel scope gate.
 * Statistical blend, SoK, actuarial proposals, and schedule snapshots activate only for Tile.
 * Expand later via docs/TILE_FLYWHEEL_EXPANSION.md - do not enable other families here until then.
 */

import type { Project } from '@/interfaces/Project';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import { isTileProjectRun } from '@/utils/betaMetrics';
import { resolveTemplateFamily, type TemplateFamily } from '@/utils/templateFamilies';

export const FLYWHEEL_FAMILY: TemplateFamily = 'tile';

export function isFlywheelFamily(family: TemplateFamily): boolean {
  return family === FLYWHEEL_FAMILY;
}

export function resolveRunFlywheelFamily(
  run: Pick<ProjectRun, 'name' | 'category'>,
  catalogProject?: Pick<Project, 'name' | 'category'> | null
): TemplateFamily | null {
  if (isTileProjectRun(run, catalogProject)) return 'tile';
  return null;
}

/** True when P50/P80 blend, SoK buffers, and Tile learning infra should run. */
export function isTileFlywheelEnabled(
  run: Pick<ProjectRun, 'name' | 'category'>,
  catalogProject?: Pick<Project, 'name' | 'category'> | null
): boolean {
  return resolveRunFlywheelFamily(run, catalogProject) === FLYWHEEL_FAMILY;
}

export function isTileFlywheelProject(project: Pick<Project, 'name' | 'category'>): boolean {
  return resolveTemplateFamily(project.name, normalizeCategories(project.category)) === FLYWHEEL_FAMILY;
}

function normalizeCategories(category: Project['category'] | string | null | undefined): string[] {
  if (Array.isArray(category)) return category.filter(Boolean).map(String);
  if (typeof category === 'string' && category.trim()) return [category];
  return [];
}
