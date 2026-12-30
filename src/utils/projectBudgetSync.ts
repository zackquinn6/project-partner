/**
 * Hydrate and sync helpers for project_run_budget_lines.
 */

import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import {
  calculateLineAmount,
  clampUnitCost,
  isBudgetMaterialTier,
  resolveBudgetLineQuantity,
  unitCostForTier,
  type BudgetMaterialTier,
  type BudgetLineCategory,
} from '@/utils/projectBudget';
import { loadShoppingRollupForRun } from '@/utils/shoppingPlan';
import {
  selectedShoppingChoice,
  type ShoppingRollupRow,
} from '@/utils/shoppingRollup';
import { isToolRequirementOwned, loadUserOwnedTools } from '@/utils/ownedToolsMatching';
import { projectRunFromSupabaseRow } from '@/utils/projectRunFromSupabaseRow';
import { readShoppingPreferences } from '@/utils/shoppingRollup';

type TemplateBudgetLine = Database['public']['Tables']['project_budget_lines']['Row'];
export type RunBudgetLine = Database['public']['Tables']['project_run_budget_lines']['Row'];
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

function storedNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function requiredStoredNumber(value: unknown, label: string): number {
  const parsed = storedNumber(value);
  if (parsed == null) throw new Error(`${label} is missing.`);
  return parsed;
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
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) {
    throw new Error('Sign in to read template budget lines.');
  }

  const { data: allowed, error: accessError } = await supabase.rpc(
    'can_caller_read_template_risk_authoring',
    { p_project_id: projectId }
  );
  if (accessError) throw accessError;
  if (allowed !== true) {
    throw new Error('Not authorized to read template budget lines.');
  }

  const { data, error } = await supabase
    .from('project_budget_lines')
    .select('*')
    .eq('project_id', projectId)
    .order('display_order', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

function resolveTier(ctx: BudgetHydrateContext): BudgetMaterialTier | null {
  if (isBudgetMaterialTier(ctx.materialTier)) return ctx.materialTier;
  return null;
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
    quantityPerScalingUnit: requiredStoredNumber(template.quantity_per_scaling_unit, 'Template quantity per scaling unit'),
    baseQuantity: requiredStoredNumber(template.base_quantity, 'Template base quantity'),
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
  const selectedUnitCost =
    tier == null
      ? null
      : clampUnitCost(
          unitCostForTier(
            {
              unit_cost_min: storedNumber(template.unit_cost_min),
              unit_cost_max: storedNumber(template.unit_cost_max),
              unit_cost_economy: storedNumber(template.unit_cost_economy),
              unit_cost_mid: storedNumber(template.unit_cost_mid),
              unit_cost_premium: storedNumber(template.unit_cost_premium),
            },
            tier
          ),
          storedNumber(template.unit_cost_min),
          storedNumber(template.unit_cost_max)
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
    unit_cost_min: storedNumber(template.unit_cost_min),
    unit_cost_max: storedNumber(template.unit_cost_max),
    unit_cost_economy: storedNumber(template.unit_cost_economy),
    unit_cost_mid: storedNumber(template.unit_cost_mid),
    unit_cost_premium: storedNumber(template.unit_cost_premium),
    scales_with_project: template.scales_with_project,
    quantity_per_scaling_unit: requiredStoredNumber(template.quantity_per_scaling_unit, 'Template quantity per scaling unit'),
    base_quantity: requiredStoredNumber(template.base_quantity, 'Template base quantity'),
    selected_quality_tier: tier,
    tier_overridden: false,
    selected_unit_cost: selectedUnitCost,
    quantity,
    quantity_overridden: false,
    calculated_amount: calculateLineAmount(selectedUnitCost, quantity),
    catalog_unit_cost: selectedUnitCost,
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
          unit_cost_min: storedNumber(line.unit_cost_min),
          unit_cost_max: storedNumber(line.unit_cost_max),
          unit_cost_economy: storedNumber(line.unit_cost_economy),
          unit_cost_mid: storedNumber(line.unit_cost_mid),
          unit_cost_premium: storedNumber(line.unit_cost_premium),
        },
        tier
      ),
      storedNumber(line.unit_cost_min),
      storedNumber(line.unit_cost_max)
    );
    const quantity = storedNumber(line.quantity);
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
    if (
      line.source_kind === 'risk_contingency' ||
      line.source_kind === 'profile_contingency' ||
      line.source_kind === 'shopping'
    ) {
      continue;
    }

    const quantity = resolveBudgetLineQuantity({
      scalesWithProject: line.scales_with_project,
      quantityPerScalingUnit: requiredStoredNumber(line.quantity_per_scaling_unit, 'Budget quantity per scaling unit'),
      baseQuantity: requiredStoredNumber(line.base_quantity, 'Budget base quantity'),
      initialSizing: ctx.initialSizing,
      typicalProjectSize: ctx.typicalProjectSize,
      spaceSizingTotal: ctx.spaceSizingTotal,
      riskLevel: ctx.materialRiskLevel,
      applyWaste: line.category === 'material',
    });
    const selectedUnitCost = storedNumber(line.selected_unit_cost);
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

async function currentRiskImpactSum(projectRunId: string): Promise<number> {
  const { data: risks, error: riskErr } = await supabase
    .from('project_run_risks')
    .select('budget_impact_low, budget_impact_high, hidden_from_register, excluded_by_customization')
    .eq('project_run_id', projectRunId);

  if (riskErr) throw riskErr;

  let impactSum = 0;
  for (const risk of risks ?? []) {
    if (risk.hidden_from_register || risk.excluded_by_customization) continue;
    const low = storedNumber(risk.budget_impact_low);
    const high = storedNumber(risk.budget_impact_high);
    if (low != null && high != null) impactSum += (low + high) / 2;
    else if (high != null) impactSum += high;
    else if (low != null) impactSum += low;
  }
  return Math.round(impactSum * 100) / 100;
}

/**
 * Homeowner contingency. Does not roll risk impacts into the plan total.
 * Removes a leftover auto-summed risk contingency so the homeowner can set an amount.
 */
export async function syncRiskContingencyBudgetLine(
  projectRunId: string,
  options: { contingencyPercent?: number | null; amount?: number | null } = {}
): Promise<void> {
  const { data: existing, error: existingErr } = await supabase
    .from('project_run_budget_lines')
    .select('id, calculated_amount, contingency_percent, quantity_overridden, tier_overridden')
    .eq('project_run_id', projectRunId)
    .eq('source_kind', 'risk_contingency')
    .maybeSingle();

  if (existingErr) throw existingErr;

  const chosenAmount = storedNumber(options.amount);
  const chosenPercent = storedNumber(options.contingencyPercent);

  if (chosenAmount == null && chosenPercent == null) {
    if (existing?.id) {
      const existingAmount = storedNumber(existing.calculated_amount);
      const autoSum = await currentRiskImpactSum(projectRunId);
      if (existingAmount != null && existingAmount === autoSum) {
        const { error } = await supabase.from('project_run_budget_lines').delete().eq('id', existing.id);
        if (error) throw error;
      }
    }
    return;
  }

  let amount = chosenAmount;
  if (amount == null && chosenPercent != null) {
    const lines = await loadRunBudgetLines(projectRunId);
    const baseTotal = lines
      .filter((line) => line.source_kind !== 'profile_contingency' && line.source_kind !== 'risk_contingency')
      .reduce((sum, line) => {
        const lineAmount = storedNumber(line.calculated_amount);
        return lineAmount == null ? sum : sum + lineAmount;
      }, 0);
    amount = Math.round(baseTotal * (chosenPercent / 100) * 100) / 100;
  }
  if (amount == null) throw new Error('Contingency amount is missing.');

  const patch = {
    line_title: 'Contingency',
    line_description: chosenPercent != null ? `${chosenPercent}% of planned costs` : 'Homeowner contingency',
    category: 'other' as BudgetLineCategory,
    selected_quality_tier: null as string | null,
    selected_unit_cost: amount,
    quantity: 1,
    calculated_amount: amount,
    unit_cost_min: amount,
    unit_cost_max: amount,
    unit_cost_economy: amount,
    unit_cost_mid: amount,
    unit_cost_premium: amount,
    scales_with_project: false,
    quantity_overridden: false,
    tier_overridden: false,
    source_kind: 'risk_contingency',
    contingency_percent: chosenPercent,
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
  const lines = await loadRunBudgetLines(projectRunId);
  const existing = lines.find((l) => l.source_kind === 'profile_contingency');

  if (contingencyPercent == null || !Number.isFinite(contingencyPercent) || contingencyPercent <= 0) {
    if (existing) {
      const { error } = await supabase.from('project_run_budget_lines').delete().eq('id', existing.id);
      if (error) throw error;
    }
    return;
  }

  const baseTotal = lines
    .filter((l) => l.source_kind !== 'profile_contingency' && l.source_kind !== 'risk_contingency')
    .reduce((sum, l) => {
      const amount = storedNumber(l.calculated_amount);
      return amount == null ? sum : sum + amount;
    }, 0);

  const amount = Math.round(baseTotal * (contingencyPercent / 100) * 100) / 100;
  const patch = {
    line_title: 'Contingency buffer',
    line_description: `${contingencyPercent}% of planned costs`,
    category: 'other' as const,
    selected_quality_tier: null as string | null,
    selected_unit_cost: amount,
    quantity: 1,
    calculated_amount: amount,
    unit_cost_min: amount,
    unit_cost_max: amount,
    unit_cost_economy: amount,
    unit_cost_mid: amount,
    unit_cost_premium: amount,
    scales_with_project: false,
    quantity_overridden: false,
    tier_overridden: false,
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
  } else {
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

  const leftoverRisk = lines.find((l) => l.source_kind === 'risk_contingency');
  if (leftoverRisk) {
    const { error } = await supabase.from('project_run_budget_lines').delete().eq('id', leftoverRisk.id);
    if (error) throw error;
  }
}

function shoppingLineCoveredByTemplate(
  row: ShoppingRollupRow,
  templateLines: RunBudgetLine[]
): boolean {
  const choice = selectedShoppingChoice(row);
  if (choice.libraryId == null) return false;
  return templateLines.some(
    (line) =>
      line.source_kind === 'template' &&
      typeof line.material_id === 'string' &&
      line.material_id === choice.libraryId
  );
}

function toolRowOwned(row: ShoppingRollupRow, ownedTools: Awaited<ReturnType<typeof loadUserOwnedTools>>): boolean {
  // A tool added by hand is a deliberate purchase, even when one like it is owned.
  if (row.isCustom) return false;
  const choice = selectedShoppingChoice(row);
  if (
    isToolRequirementOwned(
      { id: choice.id, name: choice.name, library_id: choice.libraryId },
      ownedTools
    )
  ) {
    return true;
  }
  return row.alternatives.some((alternative) =>
    isToolRequirementOwned(
      { id: alternative.id, name: alternative.name, library_id: alternative.libraryId },
      ownedTools
    )
  );
}

function shoppingInsert(
  projectRunId: string,
  row: ShoppingRollupRow,
  displayOrder: number,
  tier: BudgetMaterialTier | null
): RunBudgetLineInsert | null {
  const choice = selectedShoppingChoice(row);
  const quantity = choice.quantity;
  if (quantity == null) return null;
  const catalogUnitCost = choice.catalogUnitPrice;
  const selectedUnitCost = choice.unitPrice;
  return {
    project_run_id: projectRunId,
    template_budget_line_id: null,
    line_title: choice.name,
    line_description: choice.description || null,
    category: row.kind === 'tool' ? 'tools' : 'material',
    display_order: displayOrder,
    material_id: row.kind === 'material' ? choice.libraryId : null,
    cost_unit: 'per_unit',
    unit_cost_min: catalogUnitCost,
    unit_cost_max: catalogUnitCost,
    unit_cost_economy: catalogUnitCost,
    unit_cost_mid: catalogUnitCost,
    unit_cost_premium: catalogUnitCost,
    scales_with_project: false,
    quantity_per_scaling_unit: quantity,
    base_quantity: quantity,
    selected_quality_tier: tier,
    tier_overridden: selectedUnitCost !== catalogUnitCost,
    selected_unit_cost: selectedUnitCost,
    quantity,
    quantity_overridden: choice.quantityOverridden,
    calculated_amount: calculateLineAmount(selectedUnitCost, quantity),
    catalog_unit_cost: catalogUnitCost,
    shopping_item_key: row.id,
    source_kind: 'shopping',
  };
}

/**
 * Generate or refresh shopping-sourced budget lines from the consolidated list.
 * Homeowner prices stay on the line. Homeowner quantities come through the shopping list,
 * so Budget and Shopping always show the same number.
 */
export async function syncShoppingBudgetForRun(projectRunId: string): Promise<void> {
  const { data: rawRun, error: runError } = await supabase
    .from('project_runs')
    .select('*')
    .eq('id', projectRunId)
    .single();
  if (runError) throw runError;
  const run = projectRunFromSupabaseRow(rawRun as Record<string, unknown>);
  if (!run) throw new Error('Project run could not be loaded for shopping budget sync.');

  const rollup = await loadShoppingRollupForRun(run);
  const preferences = readShoppingPreferences(run.shopping_checklist_data);
  const tier = isBudgetMaterialTier(preferences.qualityTierPreference)
    ? preferences.qualityTierPreference
    : null;
  const ownerId = typeof rawRun.user_id === 'string' ? rawRun.user_id : null;
  const ownedTools = ownerId ? await loadUserOwnedTools(ownerId) : [];
  const existing = await loadRunBudgetLines(projectRunId);
  const templateLines = existing.filter((line) => line.source_kind === 'template');
  const existingShopping = new Map(
    existing
      .filter((line) => line.source_kind === 'shopping' && line.shopping_item_key)
      .map((line) => [line.shopping_item_key as string, line])
  );

  const wanted = new Map<string, ShoppingRollupRow>();
  for (const row of rollup.materials) {
    if (shoppingLineCoveredByTemplate(row, templateLines)) continue;
    wanted.set(row.id, row);
  }
  for (const row of rollup.tools) {
    if (toolRowOwned(row, ownedTools)) continue;
    wanted.set(row.id, row);
  }

  // Written as one request each: a tile run has well over a hundred lines, and saving them
  // one at a time kept Budget on its loading message for many seconds.
  const toInsert: RunBudgetLineInsert[] = [];
  const toUpdate: RunBudgetLineInsert[] = [];
  const toDelete: string[] = [];

  let displayOrder = 100;
  for (const row of wanted.values()) {
    const insert = shoppingInsert(projectRunId, row, displayOrder, tier);
    displayOrder += 1;
    const current = existingShopping.get(row.id);
    if (!insert) {
      if (current && !current.tier_overridden) toDelete.push(current.id);
      continue;
    }
    if (!current) {
      toInsert.push(insert);
      continue;
    }

    const quantity = storedNumber(insert.quantity);
    // An override only counts while it holds a price. An empty one must not hide a later price.
    const keepsOwnPrice = current.tier_overridden && storedNumber(current.selected_unit_cost) != null;
    const selectedUnitCost = keepsOwnPrice
      ? storedNumber(current.selected_unit_cost)
      : insert.selected_unit_cost;
    toUpdate.push({
      ...current,
      line_title: insert.line_title,
      line_description: insert.line_description,
      category: insert.category,
      display_order: insert.display_order,
      material_id: insert.material_id,
      quantity,
      quantity_overridden: insert.quantity_overridden,
      tier_overridden: keepsOwnPrice || insert.tier_overridden,
      selected_unit_cost: selectedUnitCost,
      catalog_unit_cost: insert.catalog_unit_cost,
      calculated_amount: calculateLineAmount(selectedUnitCost, quantity),
      unit_cost_min: insert.unit_cost_min,
      unit_cost_max: insert.unit_cost_max,
      unit_cost_economy: insert.unit_cost_economy,
      unit_cost_mid: insert.unit_cost_mid,
      unit_cost_premium: insert.unit_cost_premium,
      selected_quality_tier: keepsOwnPrice ? current.selected_quality_tier : insert.selected_quality_tier,
      updated_at: new Date().toISOString(),
    });
  }
  for (const [key, line] of existingShopping) {
    if (!wanted.has(key)) toDelete.push(line.id);
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from('project_run_budget_lines').insert(toInsert);
    if (error) throw error;
  }
  if (toUpdate.length > 0) {
    const { error } = await supabase.from('project_run_budget_lines').upsert(toUpdate);
    if (error) throw error;
  }
  if (toDelete.length > 0) {
    const { error } = await supabase.from('project_run_budget_lines').delete().in('id', toDelete);
    if (error) throw error;
  }
}

/**
 * Put a shopping price on its budget line. The price itself is stored with the run's shopping
 * data first, through updateProjectRun. Clearing it hands the line back to the catalog price
 * on the next shopping sync.
 */
export async function applyShoppingPriceToBudgetLine(
  projectRunId: string,
  shoppingItemKey: string,
  unitPrice: number | null
): Promise<void> {
  const { data: line, error: lineError } = await supabase
    .from('project_run_budget_lines')
    .select('id, quantity')
    .eq('project_run_id', projectRunId)
    .eq('shopping_item_key', shoppingItemKey)
    .maybeSingle();
  if (lineError) throw lineError;
  if (line?.id) {
    const quantity = storedNumber(line.quantity);
    const { error } = await supabase
      .from('project_run_budget_lines')
      .update({
        selected_unit_cost: unitPrice,
        calculated_amount: calculateLineAmount(unitPrice, quantity),
        tier_overridden: unitPrice != null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', line.id);
    if (error) throw error;
  }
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
  const preferences = readShoppingPreferences(shopping);

  const { data: spaces } = await supabase
    .from('project_run_spaces')
    .select('scale_value, sizing_by_unit')
    .eq('project_run_id', projectRunId);

  let spaceSizingTotal = 0;
  let sawSpaceSize = false;
  for (const space of spaces ?? []) {
    const byUnit =
      space.sizing_by_unit && typeof space.sizing_by_unit === 'object' && !Array.isArray(space.sizing_by_unit)
        ? (space.sizing_by_unit as Record<string, unknown>)
        : null;
    if (byUnit) {
      for (const raw of Object.values(byUnit)) {
        const value = storedNumber(raw);
        if (value != null && value > 0) {
          spaceSizingTotal += value;
          sawSpaceSize = true;
        }
      }
    } else {
      const value = storedNumber(space.scale_value);
      if (value != null && value > 0) {
        spaceSizingTotal += value;
        sawSpaceSize = true;
      }
    }
  }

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
      .eq('user_id', run.user_id)
      .maybeSingle();
    contingencyPercent = storedNumber(profile?.contingency_percent);
  }

  return {
    initialSizing: typeof run.initial_sizing === 'string' || typeof run.initial_sizing === 'number'
      ? run.initial_sizing
      : null,
    typicalProjectSize,
    spaceSizingTotal: sawSpaceSize ? spaceSizingTotal : null,
    materialRiskLevel: preferences.materialRiskLevel,
    materialTier: preferences.qualityTierPreference,
    contingencyPercent,
  };
}

/**
 * Full create-time budget assembly: template lines, shopping lines, and contingency.
 */
export async function assembleProjectRunBudget(
  projectRunId: string,
  templateProjectId: string
): Promise<void> {
  const ctx = await buildHydrateContextFromRun(projectRunId);
  await syncTemplateBudgetLinesToProjectRun(projectRunId, templateProjectId, ctx);
  await refreshBudgetLineQuantities(projectRunId, ctx);
  if (ctx.materialTier && isBudgetMaterialTier(ctx.materialTier)) {
    await applyShoppingQualityTierToBudgetLines(projectRunId, ctx.materialTier, {
      respectOverrides: true,
    });
  }
  await syncShoppingBudgetForRun(projectRunId);
  if (ctx.contingencyPercent != null && ctx.contingencyPercent > 0) {
    await syncProfileContingencyBudgetLine(projectRunId, ctx.contingencyPercent);
  } else {
    await syncRiskContingencyBudgetLine(projectRunId, {
      contingencyPercent: null,
    });
  }
}
