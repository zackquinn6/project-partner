import { supabase } from '@/integrations/supabase/client';
import type { Phase } from '@/interfaces/Project';

function collectStepIds(phases: Phase[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const phase of phases) {
    for (const op of phase.operations || []) {
      for (const step of op.steps || []) {
        if (!step.id || seen.has(step.id)) continue;
        seen.add(step.id);
        ids.push(step.id);
      }
    }
  }
  return ids;
}

export async function hydrateLastChanceOnPhases(phases: Phase[]): Promise<Phase[]> {
  if (!phases.length) return phases;
  const ids = collectStepIds(phases);
  if (ids.length === 0) return phases;

  const { data, error } = await supabase
    .from('operation_steps')
    .select('id, last_chance_to_fix')
    .in('id', ids);
  if (error) throw new Error(error.message);

  const flags = new Map<string, boolean>();
  for (const row of data || []) {
    flags.set(row.id, row.last_chance_to_fix === true);
  }

  return phases.map((phase) => ({
    ...phase,
    operations: (phase.operations || []).map((op) => ({
      ...op,
      steps: (op.steps || []).map((step) => ({
        ...step,
        lastChanceToFix: flags.has(step.id)
          ? flags.get(step.id) === true
          : step.lastChanceToFix === true,
      })),
    })),
  }));
}
