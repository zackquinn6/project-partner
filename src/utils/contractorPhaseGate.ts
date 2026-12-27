import { supabase } from '@/integrations/supabase/client';
import type { Phase } from '@/interfaces/Project';

export type ContractorAssignmentGate = {
  id: string;
  phase_id: string | null;
  phase_name: string;
  signed_off_at: string | null;
  proof_photo_ids: string[] | null;
};

export async function loadContractorAssignmentsForRun(
  projectRunId: string,
): Promise<ContractorAssignmentGate[]> {
  const { data, error } = await supabase
    .from('contractor_phase_assignments')
    .select('id, phase_id, phase_name, signed_off_at, proof_photo_ids')
    .eq('project_run_id', projectRunId);
  if (error) throw error;
  return (data || []) as ContractorAssignmentGate[];
}

export function assignmentForPhase(
  assignments: ContractorAssignmentGate[],
  phase: { id?: string; name: string },
): ContractorAssignmentGate | undefined {
  return assignments.find((row) => {
    if (phase.id && row.phase_id) return row.phase_id === phase.id;
    return row.phase_name === phase.name;
  });
}

export function assignmentIsSignedOff(row: ContractorAssignmentGate): boolean {
  return Boolean(row.signed_off_at) && (row.proof_photo_ids?.length ?? 0) > 0;
}

/**
 * Completing the last remaining step of a contractor-assigned phase requires
 * homeowner sign-off with proof photos.
 */
export function contractorSignOffBlocksPhaseComplete(params: {
  assignments: ContractorAssignmentGate[];
  phase: { id?: string; name: string };
  remainingIncompleteInPhase: number;
}): string | null {
  if (params.remainingIncompleteInPhase > 1) return null;
  const assignment = assignmentForPhase(params.assignments, params.phase);
  if (!assignment) return null;
  if (assignmentIsSignedOff(assignment)) return null;
  return `${params.phase.name} is assigned to a contractor. Record photo proof and sign-off before finishing this phase.`;
}

export function previousAssignedPhaseBlocksStep(params: {
  assignments: ContractorAssignmentGate[];
  phases: Phase[];
  currentPhase: { id?: string; name: string };
}): string | null {
  const index = params.phases.findIndex((phase) => {
    if (params.currentPhase.id && phase.id) return phase.id === params.currentPhase.id;
    return phase.name === params.currentPhase.name;
  });
  if (index <= 0) return null;
  const previous = params.phases[index - 1];
  const assignment = assignmentForPhase(params.assignments, previous);
  if (!assignment) return null;
  if (assignmentIsSignedOff(assignment)) return null;
  return `${previous.name} is assigned to a contractor and is not signed off yet.`;
}
