/**
 * Step item ids stay stable when a catalog product is replaced one-for-one.
 * A split or removal that drops a referenced id must be mapped explicitly.
 */

export type StepItemKind = 'tool' | 'material' | 'output' | 'process_variable';

export type StepItemRef = {
  kind: StepItemKind;
  id: string;
};

type ItemRecord = { id?: unknown };

function itemIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const ids: string[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = (item as ItemRecord).id;
    if (typeof id === 'string' && id.trim() !== '') ids.push(id.trim());
  }
  return ids;
}

function replaceId(raw: unknown, fromId: string, toId: string): unknown {
  if (!Array.isArray(raw)) return raw;
  return raw.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const record = item as Record<string, unknown>;
    if (record.id === fromId) return { ...record, id: toId };
    return item;
  });
}

export function preserveOneToOneStepItemIds(params: {
  previous: Record<StepItemKind, unknown>;
  next: Record<StepItemKind, unknown>;
  referenced: readonly StepItemRef[];
}): {
  next: Record<StepItemKind, unknown>;
  unresolved: StepItemRef[];
} {
  const next = { ...params.next };
  const unresolved: StepItemRef[] = [];

  for (const kind of ['tool', 'material', 'output', 'process_variable'] as const) {
    const previousIds = itemIds(params.previous[kind]);
    const nextIds = itemIds(next[kind]);
    const removed = previousIds.filter((id) => !nextIds.includes(id));
    const added = nextIds.filter((id) => !previousIds.includes(id));
    const referencedRemoved = params.referenced.filter(
      (ref) => ref.kind === kind && removed.includes(ref.id)
    );

    if (referencedRemoved.length === 0) continue;

    if (referencedRemoved.length === 1 && removed.length === 1 && added.length === 1) {
      next[kind] = replaceId(next[kind], added[0], referencedRemoved[0].id);
      continue;
    }

    unresolved.push(...referencedRemoved);
  }

  return { next, unresolved };
}

export function missingReferencedStepItems(
  items: Record<StepItemKind, unknown>,
  referenced: readonly StepItemRef[]
): StepItemRef[] {
  return referenced.filter((ref) => !itemIds(items[ref.kind]).includes(ref.id));
}
