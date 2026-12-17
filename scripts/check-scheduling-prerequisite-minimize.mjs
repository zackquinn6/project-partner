/**
 * Smoke checks for transitive reduction of scheduling_prerequisites.
 * Run: node scripts/check-scheduling-prerequisite-minimize.mjs
 *
 * Inlined algorithm mirrors src/utils/schedulingPrerequisiteMinimize.ts
 * so this script runs without a TS loader.
 */

function parsePrerequisites(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!Array.isArray(v)) continue;
    const ids = v.filter((x) => typeof x === 'string' && x.length > 0);
    if (ids.length > 0) out[k] = ids;
  }
  return out;
}

function countEdges(map) {
  let n = 0;
  for (const preds of Object.values(map)) n += preds.length;
  return n;
}

function canReach(from, to, adjacency, blockedDirectEdge) {
  const stack = [from];
  const seen = new Set();
  while (stack.length > 0) {
    const cur = stack.pop();
    if (cur === to) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const n of adjacency.get(cur) ?? []) {
      if (blockedDirectEdge && cur === blockedDirectEdge.from && n === blockedDirectEdge.to) {
        continue;
      }
      if (!seen.has(n)) stack.push(n);
    }
  }
  return false;
}

function detectCycle(adjacency, nodes) {
  const visiting = new Set();
  const visited = new Set();
  const visit = (id) => {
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

function minimizeSchedulingPrerequisites(raw) {
  const RESERVED = new Set(['__decision_tree_config__', '__general_project_decisions__']);
  const parsed = parsePrerequisites(raw);
  const edges = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (RESERVED.has(k)) continue;
    const preds = [...new Set(v.filter((id) => id !== k))];
    if (preds.length > 0) edges[k] = preds;
  }
  const beforeCount = countEdges(edges);
  const nodes = new Set();
  const adjacency = new Map();
  for (const [dependent, preds] of Object.entries(edges)) {
    nodes.add(dependent);
    for (const p of preds) {
      nodes.add(p);
      if (!adjacency.has(p)) adjacency.set(p, []);
      adjacency.get(p).push(dependent);
    }
  }
  if (detectCycle(adjacency, [...nodes])) {
    return { minimized: edges, removedCount: 0, hasCycle: true };
  }
  const minimized = {};
  for (const [dependent, preds] of Object.entries(edges)) {
    const kept = [];
    for (const pred of preds) {
      if (!canReach(pred, dependent, adjacency, { from: pred, to: dependent })) {
        kept.push(pred);
      }
    }
    if (kept.length > 0) minimized[dependent] = kept;
  }
  return {
    minimized,
    removedCount: beforeCount - countEdges(minimized),
    hasCycle: false,
  };
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// Classic: B after A; C after A and B → C keeps only B
{
  const { minimized, removedCount, hasCycle } = minimizeSchedulingPrerequisites({
    B: ['A'],
    C: ['A', 'B'],
    __decision_tree_config__: { x: { type: 'alternate' } },
  });
  assert(!hasCycle, 'no cycle');
  assert(removedCount === 1, `expected 1 removed, got ${removedCount}`);
  assert(JSON.stringify(minimized.B) === JSON.stringify(['A']), 'B→[A]');
  assert(JSON.stringify(minimized.C) === JSON.stringify(['B']), 'C→[B]');
}

// Parallel branches: both preds of D are immediate
{
  const { minimized, removedCount } = minimizeSchedulingPrerequisites({
    B: ['A'],
    C: ['A'],
    D: ['B', 'C'],
  });
  assert(removedCount === 0, 'no redundant edges');
  assert(minimized.D.length === 2, 'D keeps B and C');
}

// Linear over-chain A→B→C→D with extra long edges
{
  const { minimized, removedCount } = minimizeSchedulingPrerequisites({
    B: ['A'],
    C: ['A', 'B'],
    D: ['A', 'B', 'C'],
  });
  assert(removedCount === 3, `expected 3 removed, got ${removedCount}`);
  assert(JSON.stringify(minimized) === JSON.stringify({ B: ['A'], C: ['B'], D: ['C'] }), 'chain reduced');
}

// Cycle: refuse to reduce
{
  const { hasCycle, removedCount } = minimizeSchedulingPrerequisites({
    A: ['B'],
    B: ['A'],
  });
  assert(hasCycle, 'cycle detected');
  assert(removedCount === 0, 'no removals on cycle');
}

console.log('schedulingPrerequisiteMinimize checks passed');
