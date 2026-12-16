/**
 * Structured Scope custom-work starters from projects.custom_work_examples.
 * Invalid or missing shapes yield an empty list (no invented items).
 */

export type ProjectCustomWorkExample = {
  id: string;
  title: string;
  detail: string;
  display_order: number;
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function parseOne(raw: unknown): ProjectCustomWorkExample | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (!isNonEmptyString(row.id) || !isNonEmptyString(row.title) || !isNonEmptyString(row.detail)) {
    return null;
  }
  const orderRaw = row.display_order;
  if (typeof orderRaw !== 'number' || !Number.isFinite(orderRaw)) return null;
  return {
    id: row.id.trim(),
    title: row.title.trim(),
    detail: row.detail.trim(),
    display_order: orderRaw,
  };
}

/** Returns ordered custom-work examples, or [] when null/invalid. */
export function parseProjectCustomWorkExamples(raw: unknown): ProjectCustomWorkExample[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) return [];
  const items: ProjectCustomWorkExample[] = [];
  for (const entry of raw) {
    const item = parseOne(entry);
    if (item) items.push(item);
  }
  items.sort((a, b) => a.display_order - b.display_order || a.id.localeCompare(b.id));
  return items;
}
