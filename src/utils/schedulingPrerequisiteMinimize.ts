import {
  DECISION_TREE_CONFIG_KEY,
  GENERAL_PROJECT_DECISIONS_KEY,
} from '@/utils/decisionTreeSchedulingPrereqs';
import { parsePrerequisites } from '@/utils/schedulingPrerequisiteDeps';

const RESERVED_KEYS = new Set([DECISION_TREE_CONFIG_KEY, GENERAL_PROJECT_DECISIONS_KEY]);

export type MinimizePrerequisitesResult = {
  /** String-array predecessor map only (no reserved keys). */
  minimized: Record<string, string[]>;
  /** Edges removed by transitive reduction (dependent → redundant predecessor). */
  removedCount: number;
  /** True when a cycle was detected; minimized is unchanged from input edges. */
  hasCycle: boolean;
};

function countEdges(map: Record<string, string[]>): number {
  let n = 0;
  for (const preds of Object.values(map)) n += preds.length;
  return n;
}

/**
 * Map key = dependent (later work). Value = predecessors that must finish first.
 * Graph edge for FS: predecessor → dependent.
 * Drop edge P → D (stored as D lists P) when another path from P to D exists without that edge.
 */
function canReach(
  from: string,
  to: string,
  adjacency: Map<string, string[]>,
  blockedDirectEdge: { from: string; to: string } | null
): boolean {
  const stack = [from];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === to) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const nexts = adjacency.get(cur) ?? [];
    for (const n of nexts) {
      if (blockedDirectEdge && cur === blockedDirectEdge.from && n === blockedDirectEdge.to) {
        continue;
      }
      if (!seen.has(n)) stack.push(n);
    }
  }
  return false;
}

function detectCycle(adjacency: Map<string, string[]>, nodes: string[]): boolean {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (id: string): boolean => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const n of adjacency.get(id) ?? []) {
      if (visit(n)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };

  for (const id of nodes) {
    if (visit(id)) return true;
  }
  return false;
}

/**
 * Transitive reduction of a finish-to-start prerequisite map.
 * Keeps only immediate predecessors: if C after B and B after A, C keeps only B (not A).
 * Reserved decision-tree keys are ignored (not returned in `minimized`).
 */
export function minimizeSchedulingPrerequisites(
  raw: unknown
): MinimizePrerequisitesResult {
  const parsed = parsePrerequisites(raw);
  const edges: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (RESERVED_KEYS.has(k)) continue;
    const preds = [...new Set(v.filter((id) => typeof id === 'string' && id.length > 0 && id !== k))];
    if (preds.length > 0) edges[k] = preds;
  }

  const beforeCount = countEdges(edges);

  // Build adjacency: predecessor → dependents
  const nodes = new Set<string>();
  const adjacency = new Map<string, string[]>();
  for (const [dependent, preds] of Object.entries(edges)) {
    nodes.add(dependent);
    for (const p of preds) {
      nodes.add(p);
      if (!adjacency.has(p)) adjacency.set(p, []);
      adjacency.get(p)!.push(dependent);
    }
  }
  const nodeList = [...nodes];

  if (detectCycle(adjacency, nodeList)) {
    return {
      minimized: edges,
      removedCount: 0,
      hasCycle: true,
    };
  }

  const minimized: Record<string, string[]> = {};
  for (const [dependent, preds] of Object.entries(edges)) {
    const kept: string[] = [];
    for (const pred of preds) {
      // Drop pred if another path pred ⇝ dependent exists without this direct edge
      const redundant = canReach(pred, dependent, adjacency, { from: pred, to: dependent });
      if (!redundant) kept.push(pred);
    }
    if (kept.length > 0) minimized[dependent] = kept;
  }

  return {
    minimized,
    removedCount: beforeCount - countEdges(minimized),
    hasCycle: false,
  };
}

/**
 * Apply minimized string edges onto a full scheduling_prerequisites object,
 * preserving reserved keys and any non-array values.
 */
export function mergeMinimizedPrerequisitesIntoRaw(
  raw: unknown,
  minimized: Record<string, string[]>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (RESERVED_KEYS.has(k)) {
        out[k] = v;
        continue;
      }
      // Drop old string[] edges; re-add from minimized below
      if (Array.isArray(v)) continue;
      out[k] = v;
    }
  }
  for (const [k, preds] of Object.entries(minimized)) {
    if (preds.length > 0) out[k] = preds;
  }
  return out;
}
