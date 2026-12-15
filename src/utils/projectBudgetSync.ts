/**
 * Hydrate and sync helpers for project_run_budget_lines.
 */

import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import {
  DEFAULT_BUDGET_MATERIAL_TIER,
  calculateLineAmount,
  clampUnitCost,
  isBudgetMaterialTier,
  resolveBudgetLineQuantity,
  unitCostForTier,
  type BudgetMaterialTier,
  type BudgetLineCategory,
} from '@/utils/projectBudget';

type TemplateBudgetLine = Database['public']['Tables']['project_budget_lines']['Row'];
type RunBudgetLine = Database['public']['Tables']['project_run_budget_lines']['Row'];
type RunBudgetLineInsert = Database['public']['Tables']['project_run_budget_lines']['Insert'];
type RunBudgetLineUpdate = Database['public']['Tables']['project_run_budget_lines']['Update'];

export type BudgetHydrateContext = {
  initialSizing?: string | number | null;
  typicalProjectSize?: number | string | null;
  spaceSizingTotal?: number | null;
  materialRiskLevel?: string | null;
  materialTier?: BudgetMaterialTier | null;
  contingencyPercent?: number | null;
};

function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const n = parseFloat(String(value ?? ''));
  return Number.isFinite(n) ? n : fallback;
}

export async function loadRunBudgetLines(projectRunId: string): Promise<RunBudgetLine[]> {
  const { data, error } = await supabase
    .from('project_run_budget_lines')
    .select('*')
    .eq('project_run_id', projectRunId)
    .order('display_order', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function loadTemplateBudgetLines(projectId: string): Promise<TemplateBudgetLine[]> {
  const { data, error } = await supabase
    .from('project_budget_lines')
    .select('*')
    .eq('project_id', projectId)
    .order('display_order', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

function resolveTier(ctx: BudgetHydrateContext): BudgetMaterialTier {
  if (isBudgetMaterialTier(ctx.materialTier)) return ctx.materialTier;
  return DEFAULT_BUDGET_MATERIAL_TIER;
}

function buildQuantity(
  template: Pick<
    TemplateBudgetLine,
    | 'scales_with_project'
    | 'quantity_per_scaling_unit'
    | 'base_quantity'
    | 'category'
  >,
  ctx: BudgetHydrateContext
): number {
  return resolveBudgetLineQuantity({
    scalesWithProject: template.scales_with_project,
    quantityPerScalingUnit: num(template.quantity_per_scaling_unit, 1),
    baseQuantity: num(template.base_quantity, 1),
    initialSizing: ctx.initialSizing,
    typicalProjectSize: ctx.typicalProjectSize,
    spaceSizingTotal: ctx.spaceSizingTotal,
    riskLevel: ctx.materialRiskLevel,
    applyWaste: template.category === 'material',
  });
}

function templateToRunInsert(
  projectRunId: string,
  template: TemplateBudgetLine,
  ctx: BudgetHydrateContext,
  displayOrder: number
): RunBudgetLineInsert {
  const tier = resolveTier(ctx);
  const quantity = buildQuantity(template, ctx);
  const selectedUnitCost = clampUnitCost(
    unitCostForTier(
      {
        unit_cost_min: num(template.unit_cost_min),
        unit_cost_max: num(template.unit_cost_max),
        unit_cost_economy: num(template.unit_cost_economy),
        unit_cost_mid: num(template.unit_cost_mid),
        unit_cost_premium: num(template.unit_cost_premium),
      },
      tier
    ),
    num(template.unit_cost_min),
    num(template.unit_cost_max)
  );

  return {
    project_run_id: projectRunId,
    template_budget_line_id: template.id,
    line_title: template.line_title,
    line_description: template.line_description,
    category: template.category,
    display_order: displayOrder,
    phase_id: template.phase_id,
    section_label: template.section_label,
    material_id: template.material_id,
    cost_unit: template.cost_unit,
    unit_cost_min: num(template.unit_cost_min),
    unit_cost_max: num(template.unit_cost_max),
    unit_cost_economy: num(template.unit_cost_economy),
    unit_cost_mid: num(template.unit_cost_mid),
    unit_cost_premium: num(template.unit_cost_premium),
    scales_with_project: template.scales_with_project,
    quantity_per_scaling_unit: num(template.quantity_per_scaling_unit, 1),
    base_quantity: num(template.base_quantity, 1),
    selected_quality_tier: tier,
    tier_overridden: false,
    selected_unit_cost: selectedUnitCost,
    quantity,
    quantity_overridden: false,
    calculated_amount: calculateLineAmount(selectedUnitCost, quantity),
    source_kind: 'template',
  };
}

/**
 * Copy catalog budget lines onto a new project run. Idempotent for template ids.
 * Does not remove user-added rows (template_budget_line_id null).
 */
export async function syncTemplateBudgetLinesToProjectRun(
  projectRunId: string,
  templateProjectId: string,
  ctx: BudgetHydrateContext = {}
): Promise<void> {
  const templates = await loadTemplateBudgetLines(templateProjectId);
  if (templates.length === 0) return;

  const { data: existing, error: existingErr } = await supabase
    .from('project_run_budget_lines')
    .select('id, template_budget_line_id')
    .eq('project_run_id', projectRunId);

  if (existingErr) throw existingErr;

  const existingByTemplate = new Map<string, string>();
  for (const row of existing ?? []) {
    if (row.template_budget_line_id) {
      existingByTemplate.set(row.template_budget_line_id, row.id);
    }
  }

  const toInsert: RunBudgetLineInsert[] = [];
  const toUpdate: Array<{ id: string; patch: RunBudgetLineUpdate }> = [];

  templates.forEach((template, idx) => {
    const row = templateToRunInsert(projectRunId, template, ctx, idx);
    const existingId = existingByTemplate.get(template.id);
    if (existingId) {
      toUpdate.push({
        id: existingId,
        patch: {
          line_title: row.line_title,
          line_description: row.line_description,
          category: row.category,
          display_order: row.display_order,
          phase_id: row.phase_id,
          section_label: row.section_label,
          material_id: row.material_id,
          cost_unit: row.cost_unit,
          unit_cost_min: row.unit_cost_min,
          unit_cost_max: row.unit_cost_max,
          unit_cost_economy: row.unit_cost_economy,
          unit_cost_mid: row.unit_cost_mid,
          unit_cost_premium: row.unit_cost_premium,
          scales_with_project: row.scales_with_project,
          quantity_per_scaling_unit: row.quantity_per_scaling_unit,
          base_quantity: row.base_quantity,
          updated_at: new Date().toISOString(),
        },
      });
    } else {
      toInsert.push(row);
    }
  });

  if (toInsert.length > 0) {
    const { error } = await supabase.from('project_run_budget_lines').insert(toInsert);
    if (error) throw error;
  }

  for (const item of toUpdate) {
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update(item.patch)
      .eq('id', item.id);
    if (error) throw error;
  }
}

/**
 * Apply shopping material tier to non-overridden run budget lines.
 */
export async function applyShoppingQualityTierToBudgetLines(
  projectRunId: string,
  tier: BudgetMaterialTier,
  options: { respectOverrides?: boolean } = { respectOverrides: true }
): Promise<void> {
  const lines = await loadRunBudgetLines(projectRunId);
  const respect = options.respectOverrides !== false;

  for (const line of lines) {
    if (line.source_kind === 'risk_contingency' || line.source_kind === 'profile_contingency') {
      continue;
    }
    if (respect && line.tier_overridden) continue;

    const selectedUnitCost = clampUnitCost(
      unitCostForTier(
        {
          unit_cost_min: num(line.unit_cost_min),
          unit_cost_max: num(line.unit_cost_max),
          unit_cost_economy: num(line.unit_cost_economy),
          unit_cost_mid: num(line.unit_cost_mid),
          unit_cost_premium: num(line.unit_cost_premium),
        },
        tier
      ),
      num(line.unit_cost_min),
      num(line.unit_cost_max)
    );
    const quantity = num(line.quantity, 1);
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update({
        selected_quality_tier: tier,
        selected_unit_cost: selectedUnitCost,
        calculated_amount: calculateLineAmount(selectedUnitCost, quantity),
        tier_overridden: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', line.id);

    if (error) throw error;
  }
}

/**
 * Refresh quantities from sizing + material risk for non-overridden lines.
 */
export async function refreshBudgetLineQuantities(
  projectRunId: string,
  ctx: BudgetHydrateContext
): Promise<void> {
  const lines = await loadRunBudgetLines(projectRunId);

  for (const line of lines) {
    if (line.quantity_overridden) continue;
    if (line.source_kind === 'risk_contingency' || line.source_kind === 'profile_contingency') {
      continue;
    }

    const quantity = resolveBudgetLineQuantity({
      scalesWithProject: line.scales_with_project,
      quantityPerScalingUnit: num(line.quantity_per_scaling_unit, 1),
      baseQuantity: num(line.base_quantity, 1),
      initialSizing: ctx.initialSizing,
      typicalProjectSize: ctx.typicalProjectSize,
      spaceSizingTotal: ctx.spaceSizingTotal,
      riskLevel: ctx.materialRiskLevel,
      applyWaste: line.category === 'material',
    });
    const selectedUnitCost = num(line.selected_unit_cost);
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update({
        quantity,
        calculated_amount: calculateLineAmount(selectedUnitCost, quantity),
        updated_at: new Date().toISOString(),
      })
      .eq('id', line.id);

    if (error) throw error;
  }
}

/**
 * Upsert a single rolled risk-contingency line from register budget impacts.
 */
export async function syncRiskContingencyBudgetLine(
  projectRunId: string,
  options: { contingencyPercent?: number | null } = {}
): Promise<void> {
  const { data: risks, error: riskErr } = await supabase
    .from('project_run_risks')
    .select('budget_impact_low, budget_impact_high, hidden_from_register, excluded_by_customization')
    .eq('project_run_id', projectRunId);

  if (riskErr) throw riskErr;

  let impactSum = 0;
  for (const risk of risks ?? []) {
    if (risk.hidden_from_register || risk.excluded_by_customization) continue;
    const low = num(risk.budget_impact_low, NaN);
    const high = num(risk.budget_impact_high, NaN);
    if (Number.isFinite(low) && Number.isFinite(high)) {
      impactSum += (low + high) / 2;
    } else if (Number.isFinite(high)) {
      impactSum += high;
    } else if (Number.isFinite(low)) {
      impactSum += low;
    }
  }

  const { data: existing, error: existingErr } = await supabase
    .from('project_run_budget_lines')
    .select('id')
    .eq('project_run_id', projectRunId)
    .eq('source_kind', 'risk_contingency')
    .maybeSingle();

  if (existingErr) throw existingErr;

  if (impactSum <= 0) {
    if (existing?.id) {
      await supabase.from('project_run_budget_lines').delete().eq('id', existing.id);
    }
    return;
  }

  const amount = Math.round(impactSum * 100) / 100;
  const patch = {
    line_title: 'Risk contingency',
    line_description: 'Rolled budget impact from the risk register',
    category: 'other' as BudgetLineCategory,
    selected_quality_tier: DEFAULT_BUDGET_MATERIAL_TIER,
    selected_unit_cost: amount,
    quantity: 1,
    calculated_amount: amount,
    unit_cost_min: amount,
    unit_cost_max: amount,
    unit_cost_economy: amount,
    unit_cost_mid: amount,
    unit_cost_premium: amount,
    scales_with_project: false,
    quantity_overridden: true,
    tier_overridden: true,
    source_kind: 'risk_contingency',
    contingency_percent: options.contingencyPercent ?? null,
    updated_at: new Date().toISOString(),
  };

  if (existing?.id) {
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update(patch)
      .eq('id', existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('project_run_budget_lines').insert({
    project_run_id: projectRunId,
    template_budget_line_id: null,
    display_order: 9000,
    cost_unit: 'lump_sum',
    base_quantity: 1,
    quantity_per_scaling_unit: 1,
    ...patch,
  });
  if (error) throw error;
}

/**
 * Seed a profile contingency buffer line when percent is set and no line exists yet.
 * Amount is percent of current non-contingency calculated total.
 */
export async function syncProfileContingencyBudgetLine(
  projectRunId: string,
  contingencyPercent: number | null | undefined
): Promise<void> {
  if (contingencyPercent == null || !Number.isFinite(contingencyPercent) || contingencyPercent <= 0) {
    return;
  }

  const lines = await loadRunBudgetLines(projectRunId);
  const existing = lines.find((l) => l.source_kind === 'profile_contingency');
  const baseTotal = lines
    .filter((l) => l.source_kind !== 'profile_contingency' && l.source_kind !== 'risk_contingency')
    .reduce((sum, l) => sum + num(l.calculated_amount), 0);

  if (baseTotal <= 0) return;

  const amount = Math.round(baseTotal * (contingencyPercent / 100) * 100) / 100;
  const patch = {
    line_title: 'Contingency buffer',
    line_description: `${contingencyPercent}% of planned costs`,
    category: 'other' as const,
    selected_quality_tier: DEFAULT_BUDGET_MATERIAL_TIER,
    selected_unit_cost: amount,
    quantity: 1,
    calculated_amount: amount,
    unit_cost_min: amount,
    unit_cost_max: amount,
    unit_cost_economy: amount,
    unit_cost_mid: amount,
    unit_cost_premium: amount,
    scales_with_project: false,
    quantity_overridden: true,
    tier_overridden: true,
    source_kind: 'profile_contingency',
    contingency_percent: contingencyPercent,
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update(patch)
      .eq('id', existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('project_run_budget_lines').insert({
    project_run_id: projectRunId,
    template_budget_line_id: null,
    display_order: 9100,
    cost_unit: 'lump_sum',
    base_quantity: 1,
    quantity_per_scaling_unit: 1,
    ...patch,
  });
  if (error) throw error;
}

export async function buildHydrateContextFromRun(
  projectRunId: string
): Promise<BudgetHydrateContext> {
  const { data: run, error } = await supabase
    .from('project_runs')
    .select('initial_sizing, scaling_unit, shopping_checklist_data, project_id, user_id')
    .eq('id', projectRunId)
    .single();

  if (error) throw error;

  const shopping =
    typeof run.shopping_checklist_data === 'string'
      ? JSON.parse(run.shopping_checklist_data)
      : run.shopping_checklist_data;

  const materialTier = isBudgetMaterialTier(shopping?.qualityTierPreference)
    ? shopping.qualityTierPreference
    : DEFAULT_BUDGET_MATERIAL_TIER;

  const materialRiskLevel =
    typeof shopping?.materialRiskLevel === 'string' ? shopping.materialRiskLevel : 'balanced';

  const { data: spaces } = await supabase
    .from('project_run_spaces')
    .select('scale_value')
    .eq('project_run_id', projectRunId);

  const spaceSizingTotal = (spaces ?? []).reduce((sum, s) => {
    const v = num(s.scale_value, 0);
    return sum + (v > 0 ? v : 0);
  }, 0);

  let typicalProjectSize: number | string | null = null;
  if (run.project_id) {
    const { data: project } = await supabase
      .from('projects')
      .select('typical_project_size')
      .eq('id', run.project_id)
      .maybeSingle();
    typicalProjectSize = project?.typical_project_size ?? null;
  }

  let contingencyPercent: number | null = null;
  if (run.user_id) {
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('contingency_percent')
      .eq('id', run.user_id)
      .maybeSingle();
    const pct = num(profile?.contingency_percent, NaN);
    contingencyPercent = Number.isFinite(pct) ? pct : null;
  }

  return {
    initialSizing: typeof run.initial_sizing === 'string' || typeof run.initial_sizing === 'number'
      ? run.initial_sizing
      : null,
    typicalProjectSize,
    spaceSizingTotal: spaceSizingTotal > 0 ? spaceSizingTotal : null,
    materialRiskLevel,
    materialTier,
    contingencyPercent,
  };
}

/**
 * Full create-time budget assembly: template lines + qty + risk/profile contingency.
 */
export async function assembleProjectRunBudget(
  projectRunId: string,
  templateProjectId: string
): Promise<void> {
  const ctx = await buildHydrateContextFromRun(projectRunId);
  await syncTemplateBudgetLinesToProjectRun(projectRunId, templateProjectId, ctx);
  await refreshBudgetLineQuantities(projectRunId, ctx);
  await applyShoppingQualityTierToBudgetLines(
    projectRunId,
    ctx.materialTier ?? DEFAULT_BUDGET_MATERIAL_TIER,
    { respectOverrides: true }
  );
  await syncRiskContingencyBudgetLine(projectRunId, {
    contingencyPercent: ctx.contingencyPercent,
  });
  await syncProfileContingencyBudgetLine(projectRunId, ctx.contingencyPercent);
}
