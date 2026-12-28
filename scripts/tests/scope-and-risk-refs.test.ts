import assert from 'node:assert/strict';
import test from 'node:test';

const { deriveScopeMeasurements, selectSpaceOperations } = await import('../../src/utils/scopeMeasurements');
const { assumptionStatementForRun } = await import('../../src/utils/projectAssumptions');
const { preserveOneToOneStepItemIds } = await import('../../src/utils/stepItemIdentity');
const { resolveKcItemLabel } = await import('../../src/utils/keyCharacteristics');

test('scope measurements follow the selected operations', () => {
  const phases = [
    {
      id: 'floor',
      name: 'Tile',
      isLinked: false,
      operations: [
        {
          id: 'set',
          name: 'Set tile',
          flowType: 'prime',
          steps: [{ id: 's1', stepType: 'scaled', scalingUnit: 'per square feet' }],
        },
        {
          id: 'caulk',
          name: 'Caulk perimeter',
          flowType: 'if-necessary',
          steps: [{ id: 's2', stepType: 'scaled', scalingUnit: 'per linear feet' }],
        },
      ],
    },
  ];

  const withoutCaulk = selectSpaceOperations(phases as never, { ifNecessaryWork: { floor: [] } });
  const withCaulk = selectSpaceOperations(phases as never, { ifNecessaryWork: { floor: ['caulk'] } });

  assert.deepEqual(
    deriveScopeMeasurements(withoutCaulk, 'per square feet', {}).map((row) => row.unit),
    ['square feet']
  );
  assert.deepEqual(
    deriveScopeMeasurements(withCaulk, 'per square feet', {}).map((row) => row.unit).sort(),
    ['linear feet', 'square feet']
  );
});

test('excluded repair work uses the stop-and-reassess wording', () => {
  const assumption = {
    id: 'a1',
    statement: 'The subfloor is firm and dry, or soft sections are replaced.',
    excludedStatement: 'The subfloor is firm and dry. If you find soft or wet sections, stop and reassess before continuing.',
    branchOperationId: 'repair',
  };
  assert.equal(
    assumptionStatementForRun(assumption as never, new Set(['repair'])),
    assumption.statement
  );
  assert.equal(
    assumptionStatementForRun(assumption as never, new Set(['other'])),
    assumption.excludedStatement
  );
  assert.throws(() =>
    assumptionStatementForRun({ ...assumption, excludedStatement: null } as never, new Set(['other']))
  );
});

test('one-to-one product replacement keeps the referenced item id', () => {
  const result = preserveOneToOneStepItemIds({
    previous: {
      tool: [{ id: 'tl-i2-saw', name: 'Wet saw' }],
      material: [],
      output: [],
      process_variable: [],
    },
    next: {
      tool: [{ id: 'tool-new', name: '10 inch tile saw' }],
      material: [],
      output: [],
      process_variable: [],
    },
    referenced: [{ kind: 'tool', id: 'tl-i2-saw' }],
  });
  assert.equal(result.unresolved.length, 0);
  assert.equal((result.next.tool as Array<{ id: string }>)[0].id, 'tl-i2-saw');
});

test('missing risk items still fail loudly', () => {
  assert.throws(() =>
    resolveKcItemLabel(
      { kind: 'tool', id: 'tl-i2-saw' },
      {
        stepTitle: 'Cut tiles to layout',
        outputs: [],
        processVariables: [],
        materials: [],
        tools: [{ id: 'tl-i2-saw-tile-saw-10in', name: 'Tile saw' }],
        instructionSections: [],
      }
    )
  );
});
