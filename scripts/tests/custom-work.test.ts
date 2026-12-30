import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Phase } from '../../src/interfaces/Project';
import {
  addCustomWork,
  customStepHours,
  customWorkRows,
  editCustomWork,
  removeCustomWork,
} from '../../src/utils/customWork';

const builtIn: Phase = { id: 'demo', name: 'Demolition', description: '', operations: [] };
const plumbing = [
  { phase: 'Plumbing', operation: 'Repair', step: 'Replace valve', hours: 2 },
  { phase: 'Plumbing', operation: 'Repair', step: 'Test for leaks', hours: null },
];

test('rows with the same phase and operation share them, and every step has its own id', () => {
  const phases = addCustomWork([builtIn], plumbing);
  assert.equal(phases.length, 2);
  assert.equal(phases[1].isCustom, true);
  assert.equal(phases[1].operations.length, 1);

  const rows = customWorkRows(phases);
  assert.deepEqual(rows.map((row) => customStepHours(row.step)), [2, null]);
  assert.equal(new Set(rows.map((row) => row.step.id)).size, 2);
});

test('custom work cannot take a built-in phase name', () => {
  const entry = { ...plumbing[0], phase: 'Demolition' };
  assert.throws(() => addCustomWork([builtIn], [entry]), /built-in phase/);
  const phases = addCustomWork([builtIn], plumbing);
  assert.throws(
    () => editCustomWork(phases, customWorkRows(phases)[0], { phase: 'Demolition' }),
    /built-in phase/
  );
});

test('editing keeps the step id, and moving the last step drops the empty phase', () => {
  const phases = addCustomWork([builtIn], [plumbing[0]]);
  phases[1].description = 'Behind the vanity';
  const [row] = customWorkRows(phases);
  const moved = editCustomWork(phases, row, { phase: 'Water', hours: 3 });

  assert.deepEqual(moved.map((phase) => phase.name), ['Demolition', 'Water']);
  assert.equal(moved[1].description, 'Behind the vanity');
  const [saved] = customWorkRows(moved);
  assert.equal(saved.step.id, row.step.id);
  assert.equal(saved.step.phaseName, 'Water');
  assert.equal(customStepHours(saved.step), 3);
});

test('clearing hours leaves them missing', () => {
  const phases = addCustomWork([], [plumbing[0]]);
  const next = editCustomWork(phases, customWorkRows(phases)[0], { hours: null });
  assert.equal(customStepHours(customWorkRows(next)[0].step), null);
});

test('removing a step keeps the rest of its phase', () => {
  const phases = addCustomWork([builtIn], plumbing);
  const next = removeCustomWork(phases, customWorkRows(phases)[0]);
  assert.deepEqual(customWorkRows(next).map((row) => row.step.step), ['Test for leaks']);
  assert.deepEqual(removeCustomWork(next, customWorkRows(next)[0]), [builtIn]);
});
