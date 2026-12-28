import { supabase } from '@/integrations/supabase/client';

export type BrokenRiskReference = {
  source: string;
  risk_id: string;
  project_id: string;
  operation_step_id: string | null;
  step_title: string | null;
  item_kind: string | null;
  item_id: string | null;
  risk_title: string | null;
};

export async function loadStepRiskItemRefs(stepId: string): Promise<Array<{ kind: 'tool' | 'material' | 'output' | 'process_variable'; id: string }>> {
  const [{ data: risks, error: riskError }, { data: modes, error: modeError }] = await Promise.all([
    supabase
      .from('project_risks')
      .select('implicated_item_kind, implicated_item_id')
      .eq('operation_step_id', stepId),
    supabase
      .from('pfmea_failure_modes')
      .select('id')
      .eq('operation_step_id', stepId),
  ]);
  if (riskError) throw new Error(`Could not load step risks: ${riskError.message}`);
  if (modeError) throw new Error(`Could not load failure modes: ${modeError.message}`);

  const refs: Array<{ kind: 'tool' | 'material' | 'output' | 'process_variable'; id: string }> = [];
  const push = (kind: string | null, id: string | null) => {
    if (kind !== 'tool' && kind !== 'material' && kind !== 'output' && kind !== 'process_variable') return;
    if (typeof id !== 'string' || id.trim() === '') return;
    refs.push({ kind, id: id.trim() });
  };
  for (const risk of risks ?? []) push(risk.implicated_item_kind, risk.implicated_item_id);

  const modeIds = (modes ?? []).map((mode) => mode.id);
  if (modeIds.length > 0) {
    const { data: causes, error: causeError } = await supabase
      .from('pfmea_potential_causes')
      .select('implicated_item_kind, implicated_item_id')
      .in('failure_mode_id', modeIds);
    if (causeError) throw new Error(`Could not load failure causes: ${causeError.message}`);
    for (const cause of causes ?? []) push(cause.implicated_item_kind, cause.implicated_item_id);
  }
  return refs;
}

export async function loadBrokenRiskReferences(projectId: string): Promise<BrokenRiskReference[]> {
  const { data, error } = await supabase.rpc('broken_risk_references', {
    p_project_id: projectId,
  });
  if (error) throw new Error(`Could not check risk references: ${error.message}`);
  if (!Array.isArray(data)) {
    throw new Error('Risk reference check returned an unexpected result.');
  }
  return data as BrokenRiskReference[];
}
