import type { Project } from '@/interfaces/Project';
import type { Task } from '@/interfaces/Scheduling';

export type SchedulingTask = Task & {
  stepId?: string;
  metadata?: { spaceId?: string };
};

function spacePart(t: SchedulingTask): string {
  const sid = t.metadata?.spaceId;
  if (typeof sid === 'string' && sid.length > 0) return sid;
  return '__single__';
}

function classifyEntityId(project: Project, id: string): 'phase' | 'operation' | 'step' | null {
  for (const ph of project.phases) {
    if (ph.id === id) return 'phase';
    for (const op of ph.operations) {
      if (op.id === id) return 'operation';
      for (const st of op.steps) {
        if (st.id === id) return 'step';
      }
    }
  }
  return null;
}

function parsePrerequisites(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(v)) continue;
    const ids = v.filter((x): x is string => typeof x === 'string' && x.length > 0);
    if (ids.length > 0) out[k] = ids;
  }
  return out;
}

export { parsePrerequisites };

/** Run-level customizer output: which if-necessary operations the homeowner kept per phase. */
export type CustomizationDecisionsForPrereqs = {
  ifNecessaryWork?: Record<string, string[]>;
};

/**
 * Remove prerequisite edges that point at if-necessary operations the user declined in Project Customizer.
 * Without this, scheduling still treats those IDs as blockers even though that work is out of scope.
 */
export function filterPrerequisitesForDeclinedIfNecessary(
  prerequisites: Record<string, string[]>,
  project: Project,
  customization: CustomizationDecisionsForPrereqs | null | undefined
): Record<string, string[]> {
  if (
    customization === null ||
    customization === undefined ||
    !Object.prototype.hasOwnProperty.call(customization, 'ifNecessaryWork')
  ) {
    return prerequisites;
  }
  const ifNecessaryWork = customization.ifNecessaryWork ?? {};

  const ineligiblePredId = new Set<string>();
  for (const phase of project.phases) {
    const selected = ifNecessaryWork[phase.id] ?? [];
    for (const op of phase.operations) {
      const ft = (op as any).flowType;
      if (ft !== 'if-necessary') continue;
      if (selected.includes(op.id)) continue;
      ineligiblePredId.add(op.id);
      for (const st of op.steps) {
        if (typeof st.id === 'string' && st.id.length > 0) {
          ineligiblePredId.add(st.id);
        }
      }
    }
  }

  if (ineligiblePredId.size === 0) {
    return prerequisites;
  }

  const out: Record<string, string[]> = {};
  for (const [dependentKey, preds] of Object.entries(prerequisites)) {
    const filtered = preds.filter((id) => !ineligiblePredId.has(id));
    if (filtered.length > 0) {
      out[dependentKey] = filtered;
    }
  }
  return out;
}

/**
 * Finish-to-start (FS) schedule constraints from the template prerequisite map.
 *
 * Semantics match standard project management:
 * - If B lists A as a predecessor, B cannot start until A finishes.
 * - Entities with no dependency path between them may run in any order (earliest-fit).
 *
 * When the map is empty, only within-operation (and space-flow) edges exist - the engine
 * may interleave work across operations/phases. When prerequisites are set, adds FS edges
 * so the scheduling engine's topological sort enforces them (same space / single-space task ids).
 * Process-map position_value is presentation only and does not create these edges.
 */
export function applySchedulingPrerequisiteDependencies(
  tasks: SchedulingTask[],
  prerequisites: Record<string, string[]>,
  project: Project
): SchedulingTask[] {
  const existingIds = new Set(tasks.map((t) => t.id));

  const stepToTaskId = new Map<string, string>();
  for (const t of tasks) {
    if (!t.stepId) continue;
    stepToTaskId.set(`${t.stepId}::${spacePart(t)}`, t.id);
  }

  const opToLastTaskId = new Map<string, string>();
  const opSpaceGroups = new Map<string, SchedulingTask[]>();
  for (const t of tasks) {
    if (!t.operationId) continue;
    const k = `${t.operationId}::${spacePart(t)}`;
    if (!opSpaceGroups.has(k)) opSpaceGroups.set(k, []);
    opSpaceGroups.get(k)!.push(t);
  }
  for (const [, list] of opSpaceGroups) {
    const opId = list[0].operationId;
    const op = project.phases.flatMap((p) => p.operations).find((o) => o.id === opId);
    if (!op || op.steps.length === 0) continue;
    let best: SchedulingTask | null = null;
    let bestIdx = -1;
    for (const t of list) {
      if (!t.stepId) continue;
      const idx = op.steps.findIndex((s) => s.id === t.stepId);
      if (idx > bestIdx) {
        bestIdx = idx;
        best = t;
      }
    }
    if (best) {
      const k = `${opId}::${spacePart(best)}`;
      opToLastTaskId.set(k, best.id);
    }
  }

  const phaseToLastTaskId = new Map<string, string>();
  const phaseSpaceGroups = new Map<string, SchedulingTask[]>();
  for (const t of tasks) {
    if (!t.phaseId) continue;
    const k = `${t.phaseId}::${spacePart(t)}`;
    if (!phaseSpaceGroups.has(k)) phaseSpaceGroups.set(k, []);
    phaseSpaceGroups.get(k)!.push(t);
  }
  for (const [, list] of phaseSpaceGroups) {
    const phaseId = list[0].phaseId;
    const phase = project.phases.find((p) => p.id === phaseId);
    if (!phase) continue;
    let best: SchedulingTask | null = null;
    let bestRank = -1;
    const rankOf = (t: SchedulingTask): number => {
      const opi = phase.operations.findIndex((o) => o.id === t.operationId);
      if (opi < 0) return -1;
      const op = phase.operations[opi];
      if (!t.stepId) return -1;
      const si = op.steps.findIndex((s) => s.id === t.stepId);
      if (si < 0) return -1;
      return opi * 1_000_000 + si;
    };
    for (const t of list) {
      const r = rankOf(t);
      if (r > bestRank) {
        bestRank = r;
        best = t;
      }
    }
    if (best) {
      phaseToLastTaskId.set(`${phaseId}::${spacePart(best)}`, best.id);
    }
  }

  const resolve = (predId: string, forTask: SchedulingTask, seen: Set<string>): string[] => {
    if (seen.has(predId)) return [];
    seen.add(predId);
    const sk = spacePart(forTask);
    const kind = classifyEntityId(project, predId);
    if (kind === 'step') {
      const id = stepToTaskId.get(`${predId}::${sk}`);
      return id && existingIds.has(id) ? [id] : [];
    }
    if (kind === 'operation') {
      let id = opToLastTaskId.get(`${predId}::${sk}`);
      if (!id && sk !== '__single__') {
        id = opToLastTaskId.get(`${predId}::__single__`);
      }
      if (id && existingIds.has(id)) return [id];
    } else if (kind === 'phase') {
      let id = phaseToLastTaskId.get(`${predId}::${sk}`);
      if (!id && sk !== '__single__') {
        id = phaseToLastTaskId.get(`${predId}::__single__`);
      }
      if (id && existingIds.has(id)) return [id];
    } else {
      return [];
    }

    const inherited = prerequisites[predId] ?? [];
    return inherited.flatMap((nextId) => resolve(nextId, forTask, seen));
  };

  const collectPredsForTask = (t: SchedulingTask): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    const entityKeys: (string | undefined)[] = [t.stepId, t.operationId, t.phaseId];
    for (const ent of entityKeys) {
      if (!ent) continue;
      const preds = prerequisites[ent];
      if (!preds || preds.length === 0) continue;
      for (const predId of preds) {
        for (const tid of resolve(predId, t, new Set<string>())) {
          if (tid !== t.id && !seen.has(tid)) {
            seen.add(tid);
            out.push(tid);
          }
        }
      }
    }
    return out;
  };

  const withCatalogPreds = tasks.map((t) => {
    const extra = collectPredsForTask(t);
    if (extra.length === 0) return t;
    const merged = [...t.dependencies];
    for (const d of extra) {
      if (!merged.includes(d)) merged.push(d);
    }
    return { ...t, dependencies: merged };
  });

  const closePhase = project.phases.find(
    (phase) => phase.isStandard === true && phase.isLinked !== true && phase.phaseOrderNumber === 'last'
  );
  if (!closePhase) return withCatalogPreds;

  const closePredIds: string[] = [];
  for (const [key, taskId] of phaseToLastTaskId) {
    if (!key.startsWith(`${closePhase.id}::`)) closePredIds.push(taskId);
  }
  if (closePredIds.length === 0) return withCatalogPreds;

  return withCatalogPreds.map((task) => {
    if (task.phaseId !== closePhase.id) return task;
    const merged = [...task.dependencies];
    for (const predId of closePredIds) {
      if (predId !== task.id && !merged.includes(predId)) merged.push(predId);
    }
    return { ...task, dependencies: merged };
  });
}
