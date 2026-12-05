import {
  MATERIALS_LIBRARY_CATEGORIES,
  type MaterialsLibraryCategory,
} from '@/utils/materialCatalogCategory';
import {
  TOOLS_LIBRARY_CATEGORIES,
  inferToolsLibraryCategoryFromNameAndHints,
  type ToolsLibraryCategory,
} from '@/utils/toolCatalogCategory';

export type ProposalCatalogEntity = 'tool' | 'material';

export type VocabProposalCategorization = {
  entity: ProposalCatalogEntity;
  category: ToolsLibraryCategory | MaterialsLibraryCategory;
  /** Required when entity is tool; omit for materials. */
  specialty_scale: 1 | 2 | 3 | null;
  source: 'heuristic' | 'ai';
};

function textOf(name: string, description?: string | null): string {
  return `${description ?? ''} ${name}`.toLowerCase();
}

function inferEntity(name: string, description?: string | null, proposedEntity?: string): ProposalCatalogEntity {
  if (proposedEntity === 'material' || proposedEntity === 'material_variation') return 'material';
  if (proposedEntity === 'tool' || proposedEntity === 'tool_variation') {
    // Some Toolio "tools" are really materials (tape, adhesive, fasteners).
    const t = textOf(name, description);
    if (
      /\b(tape|adhesive|thinset|mortar|grout|caulk(?! gun)|sandpaper|sanding pad|fastener|screw|nail|staple|glue|compound|polyurethane|underlayment|sheeting|trash bag|liner|wax ring|spacer|clip)\b/.test(
        t,
      ) &&
      !/\b(gun|tool|saw|drill|sander|grinder|hammer|wrench|knife|trowel|float|mallet)\b/.test(t)
    ) {
      return 'material';
    }
    return 'tool';
  }
  const t = textOf(name, description);
  if (
    /\b(tape|adhesive|thinset|mortar|grout|caulk(?! gun)|sandpaper|fastener|screw|nail|glue|compound|polyurethane|sheeting|trash bag|wax ring|spacer)\b/.test(
      t,
    )
  ) {
    return 'material';
  }
  return 'tool';
}

export function inferMaterialsLibraryCategoryFromNameAndHints(
  name: string,
  hints?: string | null,
): MaterialsLibraryCategory {
  const text = textOf(name, hints);
  if (
    /\b(ppe|glove|goggles|safety glasses|hard hat|respirator|ear plug|earplug|vest|high-vis|mask|coverall|chap)\b/.test(
      text,
    )
  ) {
    return 'PPE';
  }
  if (
    /\b(outlet|receptacle|switch|wall plate|wax ring|transition|drain|box shim|pigtail|wire nut|connector|cap|clip|spacer|faceplate)\b/.test(
      text,
    )
  ) {
    return 'Components';
  }
  return 'Consumables';
}

function inferSpecialtyScale(name: string, description?: string | null, category?: string): 1 | 2 | 3 {
  const text = textOf(name, description);
  if (
    /\b(hammer|tape measure|screwdriver|plier|utility knife|pencil|bucket|drop cloth|painter'?s tape|safety glasses|nitrile glove)\b/.test(
      text,
    )
  ) {
    return 1;
  }
  if (
    category === 'PPE' ||
    /\b(wet saw|tile saw|track saw|floor sander|log splitter|post[- ]hole|pressure washer|sprayer|specialty|trade)\b/.test(
      text,
    ) ||
    /\b(chap|respirator|hearing protection|coverall)\b/.test(text)
  ) {
    return 3;
  }
  return 2;
}

/**
 * Deterministic categorization from name/description (and optional proposed entity).
 * Used when AI is unavailable and as the baseline before AI refinement.
 */
export function inferVocabProposalCategorization(
  name: string,
  description?: string | null,
  proposedEntity?: string,
): VocabProposalCategorization {
  const entity = inferEntity(name, description, proposedEntity);
  if (entity === 'material') {
    return {
      entity,
      category: inferMaterialsLibraryCategoryFromNameAndHints(name, description),
      specialty_scale: null,
      source: 'heuristic',
    };
  }
  const category = inferToolsLibraryCategoryFromNameAndHints(name, description);
  return {
    entity,
    category,
    specialty_scale: inferSpecialtyScale(name, description, category),
    source: 'heuristic',
  };
}

export function isVocabProposalCategorization(value: unknown): value is VocabProposalCategorization {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (v.entity !== 'tool' && v.entity !== 'material') return false;
  if (typeof v.category !== 'string') return false;
  if (v.entity === 'tool') {
    if (!(TOOLS_LIBRARY_CATEGORIES as readonly string[]).includes(v.category)) return false;
    if (v.specialty_scale !== 1 && v.specialty_scale !== 2 && v.specialty_scale !== 3) return false;
  } else {
    if (!(MATERIALS_LIBRARY_CATEGORIES as readonly string[]).includes(v.category)) return false;
    if (v.specialty_scale != null) return false;
  }
  return true;
}
