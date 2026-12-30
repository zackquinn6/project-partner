/**
 * Run-scoped shopping rollup. Project run phases are already filtered by Scope,
 * so only work that remains on the run is counted. Quantity math lives in
 * materialQuantity.ts; this module groups products, alternatives, and quantities.
 */

import type { ProjectRun } from '@/interfaces/ProjectRun';
import {
  computeMaterialQuantity,
  type ComputedMaterialQuantity,
  type MaterialMeasurementData,
  type MaterialRiskLevel,
} from '@/utils/materialQuantity';
import { parseQualityGoalColumn } from '@/utils/qualityGoal';
import { filterPhasesForQualityGoal } from '@/utils/qualityGoal';

export type ShoppingItemKind = 'material' | 'tool';

export type ShoppingCatalogPrice = {
  /** Price per library sales unit when the catalog stores one. */
  unitPrice: number | null;
};

export type ShoppingMeasurementSet = {
  sizingByUnit: Record<string, number>;
  missingUnits: string[];
};

export type ShoppingAlternative = {
  id: string;
  libraryId: string;
  name: string;
  description: string;
  category: string;
  originalItemIds: string[];
  unit: string | null;
  quantity: number | null;
  quantityError: string | null;
  /** True when the homeowner's buy quantity stands in for the calculated one. */
  quantityOverridden: boolean;
  /** The homeowner's price when they set one, otherwise the catalog price. */
  unitPrice: number | null;
  catalogUnitPrice: number | null;
  materialData: MaterialMeasurementData | null;
  quantityDetail: ComputedMaterialQuantity | null;
};

/** A material or tool the homeowner added. Its quantity and price live with the row overrides. */
export type CustomShoppingItem = {
  id: string;
  kind: ShoppingItemKind;
  name: string;
  unit: string | null;
};

export type ShoppingRollupRow = {
  id: string;
  kind: ShoppingItemKind;
  isCustom: boolean;
  /** Null for custom items, which have no catalog entry. */
  libraryId: string | null;
  name: string;
  description: string;
  category: string;
  unit: string | null;
  originalItemIds: string[];
  usedInSteps: string[];
  /** Consumed materials sum; reusable tools use the maximum needed at once. */
  quantity: number | null;
  quantityError: string | null;
  quantityOverridden: boolean;
  /** The homeowner's price when they set one, otherwise the catalog price. */
  unitPrice: number | null;
  catalogUnitPrice: number | null;
  materialData: MaterialMeasurementData | null;
  quantityDetail: ComputedMaterialQuantity | null;
  alternatives: ShoppingAlternative[];
  selectedAlternativeId: string | null;
};

export type ShoppingRollup = {
  materials: ShoppingRollupRow[];
  tools: ShoppingRollupRow[];
  listedItemCount: number;
};

export type ShoppingPreferenceState = {
  materialRiskLevel: MaterialRiskLevel | null;
  qualityTierPreference: 'economy' | 'mid' | 'premium' | null;
  selectedAlternatives: Record<string, string>;
  unitPrices: Record<string, number>;
  /** Shopping row id to buy quantity. */
  quantityOverrides: Record<string, number>;
  customItems: CustomShoppingItem[];
  orderedItemIds: string[];
};

type RawItem = {
  kind: ShoppingItemKind;
  id: string;
  libraryId: string;
  name: string;
  description: string;
  category: string;
  unit: string | null;
  parentId: string | null;
  quantity: number | null;
  coveragePerUnit: number | null;
  coverageUnit: string | null;
  wasteFactor: number | null;
  packSize: number | null;
  stepName: string;
  occurrences: number;
};

export function shoppingRowId(kind: ShoppingItemKind, libraryId: string, unit: string | null): string {
  return `${kind}:${libraryId}:${unit ?? ''}`;
}

export function isMaterialRiskLevel(value: unknown): value is MaterialRiskLevel {
  return value === 'basics-only' || value === 'balanced' || value === 'contingency-on-everything';
}

export function readShoppingPreferences(raw: unknown): ShoppingPreferenceState {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const risk = data?.materialRiskLevel;
  const tier = data?.qualityTierPreference;
  const selected =
    data?.selectedAlternatives && typeof data.selectedAlternatives === 'object' && !Array.isArray(data.selectedAlternatives)
      ? (data.selectedAlternatives as Record<string, string>)
      : {};
  const prices =
    data?.unitPrices && typeof data.unitPrices === 'object' && !Array.isArray(data.unitPrices)
      ? (data.unitPrices as Record<string, number>)
      : {};
  const quantities =
    data?.quantityOverrides && typeof data.quantityOverrides === 'object' && !Array.isArray(data.quantityOverrides)
      ? (data.quantityOverrides as Record<string, number>)
      : {};
  const customItems = Array.isArray(data?.customItems) ? (data.customItems as CustomShoppingItem[]) : [];
  const ordered = Array.isArray(data?.orderedItems) ? data.orderedItems : [];
  const orderedItemIds: string[] = [];
  for (const item of ordered) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as { itemId?: unknown }).itemId;
    if (typeof id === 'string' && id) orderedItemIds.push(id);
  }
  return {
    materialRiskLevel: isMaterialRiskLevel(risk) ? risk : null,
    qualityTierPreference: tier === 'economy' || tier === 'mid' || tier === 'premium' ? tier : null,
    selectedAlternatives: selected,
    unitPrices: prices,
    quantityOverrides: quantities,
    customItems,
    orderedItemIds,
  };
}

/** Merge per-row edits into a stored map. A null value removes the override. */
export function mergeRowOverrides(
  current: Record<string, number>,
  changes: Record<string, number | null>,
): Record<string, number> {
  const next = { ...current };
  for (const [rowId, value] of Object.entries(changes)) {
    if (value == null) delete next[rowId];
    else next[rowId] = value;
  }
  return next;
}

function numericOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

function textOrEmpty(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function collectItems(run: ProjectRun): RawItem[] {
  const qualityGoal = parseQualityGoalColumn(run.initial_quality_goal);
  const phases = qualityGoal
    ? filterPhasesForQualityGoal(run.phases, qualityGoal, run.completedSteps ?? [])
    : run.phases ?? [];
  const items: RawItem[] = [];

  for (const phase of phases) {
    for (const operation of phase.operations ?? []) {
      if (operation.flowType === 'rework' && !operation.reworkActivation) continue;
      for (const step of operation.steps ?? []) {
        const stepName = typeof step.step === 'string' ? step.step : step.id;
        for (const material of step.materials ?? []) {
          const raw = material as unknown as Record<string, unknown>;
          if (typeof material.id !== 'string' || !material.id) {
            throw new Error(`Material on "${stepName}" is missing its step item id.`);
          }
          if (typeof material.library_id !== 'string' || !material.library_id) {
            throw new Error(`Material "${material.name}" on "${stepName}" has no library id.`);
          }
          items.push({
            kind: 'material',
            id: material.id,
            libraryId: material.library_id,
            name: material.name,
            description: textOrEmpty(material.description),
            category: textOrEmpty(material.category),
            unit: typeof material.unit === 'string' && material.unit ? material.unit : null,
            parentId: typeof raw.parentId === 'string' && raw.parentId ? raw.parentId : null,
            quantity: numericOrNull(material.quantity),
            coveragePerUnit: numericOrNull(raw.coveragePerUnit),
            coverageUnit: typeof raw.coverageUnit === 'string' && raw.coverageUnit ? raw.coverageUnit : null,
            wasteFactor: numericOrNull(raw.wasteFactor),
            packSize: numericOrNull(raw.packSize),
            stepName,
            occurrences: 1,
          });
        }
        for (const tool of step.tools ?? []) {
          const raw = tool as unknown as Record<string, unknown>;
          if (typeof tool.id !== 'string' || !tool.id) {
            throw new Error(`Tool on "${stepName}" is missing its step item id.`);
          }
          if (typeof tool.library_id !== 'string' || !tool.library_id) {
            throw new Error(`Tool "${tool.name}" on "${stepName}" has no library id.`);
          }
          const quantity = numericOrNull(raw.quantity);
          items.push({
            kind: 'tool',
            id: tool.id,
            libraryId: tool.library_id,
            name: tool.name,
            description: textOrEmpty(tool.description),
            category: textOrEmpty(tool.category),
            unit: null,
            parentId: typeof raw.parentId === 'string' && raw.parentId ? raw.parentId : null,
            quantity: quantity != null && quantity > 0 ? quantity : null,
            coveragePerUnit: null,
            coverageUnit: null,
            wasteFactor: null,
            packSize: null,
            stepName,
            occurrences: 1,
          });
        }
      }
    }
  }
  return items;
}

function groupKey(item: RawItem): string {
  return shoppingRowId(item.kind, item.libraryId, item.unit);
}

function storedNumber(libraryValue: number | null | undefined, itemValue: number | null): number | null {
  if (typeof libraryValue === 'number' && Number.isFinite(libraryValue)) return libraryValue;
  if (typeof itemValue === 'number' && Number.isFinite(itemValue)) return itemValue;
  return null;
}

function storedText(libraryValue: string | null | undefined, itemValue: string | null): string | null {
  if (typeof libraryValue === 'string' && libraryValue.trim()) return libraryValue;
  if (typeof itemValue === 'string' && itemValue.trim()) return itemValue;
  return null;
}

function measurementData(
  item: RawItem,
  library: (MaterialMeasurementData & { unitPrice: number | null }) | undefined,
): MaterialMeasurementData {
  return {
    unit: storedText(library?.unit, item.unit),
    coveragePerUnit: storedNumber(library?.coveragePerUnit, item.coveragePerUnit),
    coverageUnit: storedText(library?.coverageUnit, item.coverageUnit),
    wasteFactor: storedNumber(library?.wasteFactor, item.wasteFactor),
    packSize: storedNumber(library?.packSize, item.packSize),
  };
}

function toolQuantity(values: Array<number | null>, name: string): { quantity: number | null; error: string | null } {
  if (values.some((value) => value == null)) {
    return { quantity: null, error: `Quantity is missing for ${name}.` };
  }
  return { quantity: Math.max(...(values as number[])), error: null };
}

export function buildShoppingRollup(params: {
  run: ProjectRun;
  measurements: ShoppingMeasurementSet;
  materialLibrary: Map<string, MaterialMeasurementData & { unitPrice: number | null }>;
  toolPrices: Map<string, number | null>;
  /** Library id of a tool size -> library id of the tool it is a size of. */
  toolCoreIds: Map<string, string>;
  preferences: ShoppingPreferenceState;
}): ShoppingRollup {
  const collected = collectItems(params.run);

  // Some steps name only the tool ("Tape Measure") and others name the size to buy. One tool
  // covers both, so the general entry takes on the size that is already on the list.
  const sizeByCoreId = new Map<string, RawItem>();
  for (const item of collected) {
    if (item.kind !== 'tool') continue;
    const coreId = params.toolCoreIds.get(item.libraryId);
    if (!coreId) continue;
    const listed = sizeByCoreId.get(coreId);
    if (!listed || (listed.parentId && !item.parentId)) sizeByCoreId.set(coreId, item);
  }
  const items = collected.map((item) => {
    const size = item.kind === 'tool' ? sizeByCoreId.get(item.libraryId) : undefined;
    if (!size) return item;
    return {
      ...item,
      libraryId: size.libraryId,
      name: size.name,
      description: size.description,
      category: size.category,
    };
  });

  const byStepId = new Map<string, RawItem>();
  for (const item of items) byStepId.set(item.id, item);

  const groups = new Map<string, RawItem[]>();
  for (const item of items) {
    const key = groupKey(item);
    const list = groups.get(key);
    if (list) list.push(item);
    else groups.set(key, [item]);
  }

  const primaryKeys = new Set<string>();
  for (const [key, members] of groups) {
    if (members.some((member) => !member.parentId)) primaryKeys.add(key);
  }

  const childKeysByPrimary = new Map<string, Set<string>>();
  for (const item of items) {
    if (!item.parentId) continue;
    const parent = byStepId.get(item.parentId);
    if (!parent) continue;
    const parentKey = groupKey(parent);
    if (!primaryKeys.has(parentKey)) continue;
    const childKey = groupKey(item);
    if (childKey === parentKey) continue;
    const set = childKeysByPrimary.get(parentKey) ?? new Set<string>();
    set.add(childKey);
    childKeysByPrimary.set(parentKey, set);
  }

  const nestedKeys = new Set<string>();
  for (const children of childKeysByPrimary.values()) {
    for (const child of children) {
      if (!primaryKeys.has(child)) nestedKeys.add(child);
    }
  }

  const catalogPriceFor = (item: RawItem): number | null => {
    if (item.kind === 'material') {
      const library = params.materialLibrary.get(item.libraryId);
      return library ? library.unitPrice : null;
    }
    return params.toolPrices.has(item.libraryId) ? params.toolPrices.get(item.libraryId) ?? null : null;
  };

  const priceFor = (item: RawItem): number | null => {
    const saved = params.preferences.unitPrices[groupKey(item)];
    if (typeof saved === 'number' && Number.isFinite(saved) && saved >= 0) return saved;
    return catalogPriceFor(item);
  };

  const buildMaterialQuantity = (members: RawItem[]): {
    quantity: number | null;
    quantityError: string | null;
    quantityDetail: ComputedMaterialQuantity | null;
    materialData: MaterialMeasurementData;
  } => {
    const first = members[0];
    const library = params.materialLibrary.get(first.libraryId);
    const data = measurementData(first, library);
    try {
      const libraryCoverage =
        library && typeof library.coveragePerUnit === 'number' && Number.isFinite(library.coveragePerUnit)
          ? library.coveragePerUnit
          : null;
      if (libraryCoverage != null) {
        const detail = computeMaterialQuantity({
          materialName: first.name,
          lineQuantities: members.map((member) => member.quantity),
          material: data,
          materialRiskLevel: params.preferences.materialRiskLevel,
          sizingByUnit: params.measurements.sizingByUnit,
        });
        return { quantity: detail.buyQuantity, quantityError: null, quantityDetail: detail, materialData: data };
      }

      let needed = 0;
      let packSize: number | null = data.packSize;
      let wasteFactor: number | null = null;
      let scopeAmount: number | null = null;
      let coverageUnit: string | null = null;
      const explanations: string[] = [];
      for (const member of members) {
        const memberData = measurementData(member, library);
        if (packSize == null) packSize = memberData.packSize;
        else if (memberData.packSize != null && memberData.packSize !== packSize) {
          throw new Error(`Pack size differs across steps for ${first.name}.`);
        }
        const detail = computeMaterialQuantity({
          materialName: first.name,
          lineQuantities: [member.quantity],
          material: memberData,
          materialRiskLevel: params.preferences.materialRiskLevel,
          sizingByUnit: params.measurements.sizingByUnit,
        });
        needed += detail.neededQuantity;
        if (detail.wasteFactor != null) wasteFactor = detail.wasteFactor;
        if (detail.scopeAmount != null) scopeAmount = detail.scopeAmount;
        if (detail.coverageUnit != null) coverageUnit = detail.coverageUnit;
        if (detail.explanation != null) explanations.push(detail.explanation);
      }
      const buyQuantity = packSize != null ? Math.ceil(needed / packSize) : needed;
      if (!(buyQuantity > 0)) {
        throw new Error(`Calculated quantity for ${first.name} is not positive.`);
      }
      const detail: ComputedMaterialQuantity = {
        baseQuantity: needed,
        neededQuantity: needed,
        buyQuantity,
        packSize,
        wasteFactor,
        scopeAmount,
        coverageUnit,
        explanation: explanations.length > 0 ? explanations.join('; ') : null,
      };
      return { quantity: buyQuantity, quantityError: null, quantityDetail: detail, materialData: data };
    } catch (error) {
      return {
        quantity: null,
        quantityError: error instanceof Error ? error.message : `Quantity could not be calculated for ${first.name}.`,
        quantityDetail: null,
        materialData: data,
      };
    }
  };

  const toAlternative = (key: string): ShoppingAlternative => {
    const members = groups.get(key);
    if (!members || members.length === 0) {
      throw new Error(`Alternative group ${key} is empty.`);
    }
    const first = members[0];
    const originalItemIds = [...new Set(members.map((member) => member.id))];
    if (first.kind === 'tool') {
      const qty = toolQuantity(
        members.map((member) => member.quantity),
        first.name,
      );
      return {
        id: key,
        libraryId: first.libraryId,
        name: first.name,
        description: first.description,
        category: first.category,
        originalItemIds,
        unit: first.unit,
        quantity: qty.quantity,
        quantityError: qty.error,
        quantityOverridden: false,
        unitPrice: priceFor(first),
        catalogUnitPrice: catalogPriceFor(first),
        materialData: null,
        quantityDetail: null,
      };
    }
    const qty = buildMaterialQuantity(members);
    return {
      id: key,
      libraryId: first.libraryId,
      name: first.name,
      description: first.description,
      category: first.category,
      originalItemIds,
      unit: first.unit,
      quantity: qty.quantity,
      quantityError: qty.quantityError,
      quantityOverridden: false,
      unitPrice: priceFor(first),
      catalogUnitPrice: catalogPriceFor(first),
      materialData: qty.materialData,
      quantityDetail: qty.quantityDetail,
    };
  };

  const rows: ShoppingRollupRow[] = [];
  for (const [key, members] of groups) {
    if (nestedKeys.has(key)) continue;
    const first = members.find((member) => !member.parentId) ?? members[0];
    const primaryMembers = members.filter((member) => !member.parentId);
    const counted = primaryMembers.length > 0 ? primaryMembers : members;
    const originalItemIds = [...new Set(members.map((member) => member.id))];
    const usedInSteps = [...new Set(members.map((member) => member.stepName))];
    const childKeys = [...(childKeysByPrimary.get(key) ?? [])].filter((child) => nestedKeys.has(child));
    const alternatives = childKeys.map(toAlternative);
    const savedChoice = params.preferences.selectedAlternatives[key];
    const selectedAlternativeId =
      savedChoice && alternatives.some((alternative) => alternative.id === savedChoice) ? savedChoice : null;

    let quantity: number | null;
    let quantityError: string | null;
    let quantityDetail: ComputedMaterialQuantity | null = null;
    let materialData: MaterialMeasurementData | null = null;
    if (first.kind === 'tool') {
      const qty = toolQuantity(
        counted.map((member) => member.quantity),
        first.name,
      );
      quantity = qty.quantity;
      quantityError = qty.error;
    } else {
      const qty = buildMaterialQuantity(counted);
      quantity = qty.quantity;
      quantityError = qty.quantityError;
      quantityDetail = qty.quantityDetail;
      materialData = qty.materialData;
    }

    // A buy quantity belongs to whichever option is chosen on the row.
    const override = params.preferences.quantityOverrides[key];
    const quantityOverridden = typeof override === 'number' && Number.isFinite(override);
    if (quantityOverridden) {
      const chosen = alternatives.find((alternative) => alternative.id === selectedAlternativeId);
      if (chosen) {
        Object.assign(chosen, { quantity: override, quantityError: null, quantityOverridden: true });
      } else {
        quantity = override;
        quantityError = null;
      }
    }

    rows.push({
      id: key,
      kind: first.kind,
      isCustom: false,
      libraryId: first.libraryId,
      name: first.name,
      description: first.description,
      category: first.category,
      unit: first.unit,
      originalItemIds,
      usedInSteps,
      quantity,
      quantityError,
      quantityOverridden: quantityOverridden && selectedAlternativeId == null,
      unitPrice: priceFor(first),
      catalogUnitPrice: catalogPriceFor(first),
      materialData,
      quantityDetail,
      alternatives,
      selectedAlternativeId,
    });
  }

  for (const item of params.preferences.customItems) {
    const quantity = params.preferences.quantityOverrides[item.id];
    const unitPrice = params.preferences.unitPrices[item.id];
    rows.push({
      id: item.id,
      kind: item.kind,
      isCustom: true,
      libraryId: null,
      name: item.name,
      description: '',
      category: '',
      unit: item.unit,
      originalItemIds: [],
      usedInSteps: [],
      quantity: quantity == null ? null : quantity,
      quantityError: quantity == null ? `Quantity is missing for ${item.name}.` : null,
      quantityOverridden: false,
      unitPrice: unitPrice == null ? null : unitPrice,
      catalogUnitPrice: null,
      materialData: null,
      quantityDetail: null,
      alternatives: [],
      selectedAlternativeId: null,
    });
  }

  rows.sort((a, b) => a.name.localeCompare(b.name));
  const materials = rows.filter((row) => row.kind === 'material');
  const tools = rows.filter((row) => row.kind === 'tool');
  return {
    materials,
    tools,
    listedItemCount: materials.length + tools.length,
  };
}

export function selectedShoppingChoice(row: ShoppingRollupRow): ShoppingRollupRow | ShoppingAlternative {
  if (!row.selectedAlternativeId) return row;
  const alternative = row.alternatives.find((item) => item.id === row.selectedAlternativeId);
  if (!alternative) {
    throw new Error(`Selected alternative ${row.selectedAlternativeId} is not on ${row.name}.`);
  }
  return alternative;
}

export function shoppingRowIsOrdered(row: ShoppingRollupRow, orderedIds: ReadonlySet<string>): boolean {
  if (orderedIds.has(row.id)) return true;
  if (row.originalItemIds.some((id) => orderedIds.has(id))) return true;
  return row.alternatives.some(
    (alternative) =>
      orderedIds.has(alternative.id) || alternative.originalItemIds.some((id) => orderedIds.has(id)),
  );
}

export function shoppingSummaryCounts(
  rollup: ShoppingRollup,
  orderedIds: ReadonlySet<string>,
): { listedItemCount: number; orderedItemCount: number } {
  const rows = [...rollup.materials, ...rollup.tools];
  return {
    listedItemCount: rows.length,
    orderedItemCount: rows.filter((row) => shoppingRowIsOrdered(row, orderedIds)).length,
  };
}
