/**
 * Loads catalog prices, material measurements, and space sizing for a run,
 * then builds the shared shopping rollup used by Shopping, Budget, and Summary.
 */

import { supabase } from '@/integrations/supabase/client';
import type { ProjectRun } from '@/interfaces/ProjectRun';
import type { MaterialMeasurementData } from '@/utils/materialQuantity';
import {
  buildShoppingRollup,
  readShoppingPreferences,
  type ShoppingMeasurementSet,
  type ShoppingRollup,
} from '@/utils/shoppingRollup';

type MaterialLibraryRow = MaterialMeasurementData & { unitPrice: number | null };

function numberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}

function measurementFromRecord(record: Record<string, unknown>): MaterialLibraryRow {
  return {
    unit: textOrNull(record.unit),
    coveragePerUnit: numberOrNull(record.coverage_per_unit),
    coverageUnit: textOrNull(record.coverage_unit),
    wasteFactor: numberOrNull(record.waste_factor),
    packSize: numberOrNull(record.pack_size),
    unitPrice: numberOrNull(record.avg_cost_per_unit),
  };
}

function lowestStoredToolPrice(pricing: unknown): number | null {
  if (!Array.isArray(pricing) || pricing.length === 0) return null;
  const prices: number[] = [];
  for (const entry of pricing) {
    if (!entry || typeof entry !== 'object') continue;
    const price = numberOrNull((entry as { price?: unknown }).price);
    if (price != null && price >= 0) prices.push(price);
  }
  if (prices.length === 0) return null;
  return Math.min(...prices);
}

export async function loadShoppingMeasurements(projectRunId: string): Promise<ShoppingMeasurementSet> {
  const { data, error } = await supabase
    .from('project_run_spaces')
    .select('sizing_by_unit, scale_value, scale_unit')
    .eq('project_run_id', projectRunId);
  if (error) throw error;

  const sizingByUnit: Record<string, number> = {};
  for (const space of data ?? []) {
    const byUnit =
      space.sizing_by_unit && typeof space.sizing_by_unit === 'object' && !Array.isArray(space.sizing_by_unit)
        ? (space.sizing_by_unit as Record<string, unknown>)
        : null;
    if (byUnit) {
      for (const [unit, raw] of Object.entries(byUnit)) {
        const value = numberOrNull(raw);
        if (value == null || value <= 0) continue;
        sizingByUnit[unit] = (sizingByUnit[unit] ?? 0) + value;
      }
    } else if (typeof space.scale_unit === 'string' && space.scale_unit) {
      const value = numberOrNull(space.scale_value);
      if (value != null && value > 0) {
        sizingByUnit[space.scale_unit] = (sizingByUnit[space.scale_unit] ?? 0) + value;
      }
    }
  }
  return { sizingByUnit, missingUnits: [] };
}

async function loadMaterialLibrary(libraryIds: string[]): Promise<Map<string, MaterialLibraryRow>> {
  const library = new Map<string, MaterialLibraryRow>();
  if (libraryIds.length === 0) return library;

  const { data: materials, error: materialError } = await supabase
    .from('materials')
    .select('id, unit, avg_cost_per_unit, coverage_per_unit, coverage_unit, waste_factor, pack_size')
    .in('id', libraryIds);
  if (materialError) throw materialError;
  for (const row of materials ?? []) {
    library.set(row.id, measurementFromRecord(row as unknown as Record<string, unknown>));
  }

  const missing = libraryIds.filter((id) => !library.has(id));
  if (missing.length === 0) return library;

  const { data: variants, error: variantError } = await supabase
    .from('materials_variants')
    .select('id, material_id, coverage_per_unit, coverage_unit, waste_factor, pack_size')
    .in('id', missing);
  if (variantError) throw variantError;

  const parentIds = [...new Set((variants ?? []).map((row) => row.material_id).filter(Boolean))];
  const parents = new Map<string, MaterialLibraryRow>();
  if (parentIds.length > 0) {
    const { data: parentRows, error: parentError } = await supabase
      .from('materials')
      .select('id, unit, avg_cost_per_unit, coverage_per_unit, coverage_unit, waste_factor, pack_size')
      .in('id', parentIds);
    if (parentError) throw parentError;
    for (const row of parentRows ?? []) {
      parents.set(row.id, measurementFromRecord(row as unknown as Record<string, unknown>));
    }
  }

  for (const variant of variants ?? []) {
    const parent = parents.get(variant.material_id);
    if (!parent) {
      throw new Error(`Material variant ${variant.id} has no parent material.`);
    }
    const variantRecord = variant as unknown as Record<string, unknown>;
    library.set(variant.id, {
      unit: parent.unit,
      coveragePerUnit: numberOrNull(variantRecord.coverage_per_unit),
      coverageUnit: textOrNull(variantRecord.coverage_unit),
      wasteFactor: numberOrNull(variantRecord.waste_factor),
      packSize: numberOrNull(variantRecord.pack_size),
      unitPrice: parent.unitPrice,
    });
  }
  return library;
}

async function loadToolPrices(libraryIds: string[]): Promise<Map<string, number | null>> {
  const prices = new Map<string, number | null>();
  if (libraryIds.length === 0) return prices;

  const { data: variations, error } = await supabase
    .from('tool_variations')
    .select('id, core_item_id, pricing')
    .or(`id.in.(${libraryIds.join(',')}),core_item_id.in.(${libraryIds.join(',')})`);
  if (error) throw error;

  const grouped = new Map<string, number[]>();
  for (const id of libraryIds) grouped.set(id, []);
  for (const row of variations ?? []) {
    const price = lowestStoredToolPrice(row.pricing);
    if (price == null) continue;
    if (grouped.has(row.id)) grouped.get(row.id)!.push(price);
    if (row.core_item_id && grouped.has(row.core_item_id)) grouped.get(row.core_item_id)!.push(price);
  }
  for (const [id, values] of grouped) {
    prices.set(id, values.length === 0 ? null : Math.min(...values));
  }
  return prices;
}

function libraryIdsFromRun(run: ProjectRun): { materials: string[]; tools: string[] } {
  const materials = new Set<string>();
  const tools = new Set<string>();
  for (const phase of run.phases ?? []) {
    for (const operation of phase.operations ?? []) {
      for (const step of operation.steps ?? []) {
        for (const material of step.materials ?? []) {
          if (typeof material.library_id === 'string' && material.library_id) materials.add(material.library_id);
        }
        for (const tool of step.tools ?? []) {
          if (typeof tool.library_id === 'string' && tool.library_id) tools.add(tool.library_id);
        }
      }
    }
  }
  return { materials: [...materials], tools: [...tools] };
}

export async function loadShoppingRollupForRun(run: ProjectRun): Promise<ShoppingRollup> {
  if (!run.id) throw new Error('Shopping rollup needs a saved project run.');
  const ids = libraryIdsFromRun(run);
  const [measurements, materialLibrary, toolPrices] = await Promise.all([
    loadShoppingMeasurements(run.id),
    loadMaterialLibrary(ids.materials),
    loadToolPrices(ids.tools),
  ]);
  return buildShoppingRollup({
    run,
    measurements,
    materialLibrary,
    toolPrices,
    preferences: readShoppingPreferences(run.shopping_checklist_data),
  });
}

export function shoppingPlanSeed(): NonNullable<ProjectRun['shopping_checklist_data']> {
  return {
    orderedItems: [],
    materialLeadTimes: {},
    materialRiskLevel: 'balanced',
    qualityTierPreference: 'mid',
    selectedAlternatives: {},
    unitPrices: {},
  };
}
