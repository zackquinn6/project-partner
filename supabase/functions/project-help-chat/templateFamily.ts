/**
 * Server-owned project family for AI help. The family is always worked out
 * from saved project data, never taken from the request, so a caller cannot
 * widen or redirect the assistant's scope.
 * Mirrors src/utils/templateFamilies.ts.
 */
export const TEMPLATE_FAMILIES = ["tile", "painting", "flooring", "carpentry", "other"] as const;
export type TemplateFamily = (typeof TEMPLATE_FAMILIES)[number];

export function normalizeCategories(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean);
  }
  if (typeof value !== "string" || !value.trim()) return [];
  const text = value.trim();
  if (text.startsWith("[")) {
    try {
      return normalizeCategories(JSON.parse(text));
    } catch {
      // fall through to comma splitting
    }
  }
  return text
    .replace(/^[{[]|[}\]]$/g, "")
    .split(",")
    .map((v) => v.replace(/^["'\s]+|["'\s]+$/g, ""))
    .filter(Boolean);
}

export function resolveTemplateFamily(
  projectName: string | null | undefined,
  categories?: unknown,
): TemplateFamily {
  const name = (projectName || "").trim().toLowerCase();
  const cats = normalizeCategories(categories).map((c) => c.toLowerCase());

  if (name.includes("tile") || cats.includes("tile")) return "tile";
  if (
    name.includes("paint") || name.includes("staining") || name.includes("stain") ||
    cats.includes("painting & finishing")
  ) return "painting";
  if (
    name.includes("self-leveler") || name.includes("self leveler") || name.includes("subfloor") ||
    name.includes("radiant floor") || (cats.includes("flooring") && !name.includes("tile"))
  ) return "flooring";
  if (
    name.includes("baseboard") || name.includes("trim") || name.includes("carpentry") ||
    cats.includes("interior carpentry") || cats.includes("exterior carpentry")
  ) return "carpentry";
  return "other";
}

type NamedRecord = { name?: string | null; category?: unknown } | null | undefined;

/** Prefer the catalog template; fall back to the user's own run. Request values are never used. */
export function familyFromRecords(template: NamedRecord, run: NamedRecord): TemplateFamily {
  if (template) {
    const fromTemplate = resolveTemplateFamily(template.name, template.category);
    if (fromTemplate !== "other") return fromTemplate;
  }
  if (run) return resolveTemplateFamily(run.name, run.category);
  return "other";
}

/** Plain label for prompt text: letters, digits and basic punctuation only. */
export function promptLabel(value: string | null | undefined, max = 80): string {
  return (value || "")
    .replace(/[^\p{L}\p{N} _&\-/.,'()]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
