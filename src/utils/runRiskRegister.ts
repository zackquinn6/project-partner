/**
 * The run's risk list as the homeowner sees it: hidden and scope-excluded rows removed, and
 * authored duplicates merged. Every screen that shows a risk count reads it from here, so
 * Risk Radar, Planning Summary, and the project map always agree.
 */

import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { isActionPriority } from '@/utils/riskDimensions';
import {
  mergeAuthoredDuplicateRisks,
  riskRadarTriageLevel,
  type RiskRadarGroupableRisk,
  type RiskRadarMitigationAction,
  type RiskRadarTriageLevel,
} from '@/utils/riskRadarGrouping';

type RunRiskRow = Database['public']['Tables']['project_run_risks']['Row'];

export interface RunRegisterRisk extends RiskRadarGroupableRisk {
  operation_step_id: string | null;
  schedule_impact_low_days: number | null;
  schedule_impact_high_days: number | null;
  budget_impact_low: number | null;
  budget_impact_high: number | null;
  level: RiskRadarTriageLevel;
}

/** Register risk id -> the failure-analysis row the template marks as the same risk. */
export async function loadAuthoredDuplicateRiskLinks(
  registerRiskIds: readonly string[]
): Promise<Map<string, string>> {
  const links = new Map<string, string>();
  if (registerRiskIds.length === 0) return links;

  const { data, error } = await supabase
    .from('project_risks')
    .select('id, duplicate_of_pfmea_failure_mode_id')
    .in('id', [...registerRiskIds]);
  if (error) throw error;

  for (const row of data ?? []) {
    if (row.duplicate_of_pfmea_failure_mode_id) {
      links.set(row.id, row.duplicate_of_pfmea_failure_mode_id);
    }
  }
  return links;
}

function toRegisterRisk(row: RunRiskRow): RunRegisterRisk {
  const risk = {
    id: row.id,
    risk: row.risk_title,
    source: row.source === 'pfmea' || row.source === 'register' ? row.source : null,
    template_risk_id: row.source === 'pfmea' ? row.source_template_id : row.template_risk_id,
    operation_step_id: row.operation_step_id,
    action_priority: isActionPriority(row.action_priority) ? row.action_priority : null,
    severity: row.severity,
    mitigation_actions: Array.isArray(row.mitigation_actions)
      ? (row.mitigation_actions as unknown as RiskRadarMitigationAction[])
      : null,
    mitigation_strategy: row.mitigation_strategy,
    schedule_impact_low_days: row.schedule_impact_low_days,
    schedule_impact_high_days: row.schedule_impact_high_days,
    budget_impact_low: row.budget_impact_low,
    budget_impact_high: row.budget_impact_high,
  } satisfies RiskRadarGroupableRisk & Record<string, unknown>;
  return { ...risk, level: riskRadarTriageLevel(risk) };
}

export async function loadRunRiskRegister(projectRunId: string): Promise<RunRegisterRisk[]> {
  const { data, error } = await supabase
    .from('project_run_risks')
    .select('*')
    .eq('project_run_id', projectRunId)
    .order('display_order', { ascending: true });
  if (error) throw error;

  const visible = (data ?? [])
    .filter((row) => row.hidden_from_register !== true && row.excluded_by_customization !== true)
    .map(toRegisterRisk);
  const links = await loadAuthoredDuplicateRiskLinks(
    visible
      .filter((risk) => risk.source !== 'pfmea')
      .map((risk) => risk.template_risk_id)
      .filter((id): id is string => id != null)
  );
  return mergeAuthoredDuplicateRisks(visible, links);
}

export function countRisksByLevel(
  risks: readonly Pick<RunRegisterRisk, 'level'>[]
): Record<RiskRadarTriageLevel, number> {
  const counts: Record<RiskRadarTriageLevel, number> = { high: 0, medium: 0, low: 0 };
  for (const risk of risks) counts[risk.level] += 1;
  return counts;
}
