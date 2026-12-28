import assert from 'node:assert/strict';
import test from 'node:test';

const {
  deriveScopeMeasurements,
  findMissingScopeMeasurements,
  savedRunScopeMeasurements,
  selectSpaceOperations,
} = await import('../../src/utils/scopeMeasurements');

const floorPhase = {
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
  ],
};

const demoPhase = {
  id: 'demo',
  name: 'Remove Tile Floor',
  isLinked: true,
  sourceScalingUnit: 'per square feet',
  sourcePhaseId: 'demo-source',
  operations: [
    {
      id: 'remove',
      name: 'Remove tile',
      flowType: 'prime',
      steps: [{ id: 's-demo', stepType: 'scaled' }],
    },
  ],
};

const caulkPhase = {
  id: 'caulk-phase',
  name: 'Caulking Application',
  isLinked: true,
  sourceScalingUnit: 'per linear feet',
  sourcePhaseId: 'caulk-source',
  operations: [
    {
      id: 'caulk',
      name: 'Apply painters caulk',
      flowType: 'prime',
      steps: [{ id: 's-caulk', stepType: 'scaled' }],
    },
  ],
};

const dustPhase = {
  id: 'dust',
  name: 'Setup Dust Control',
  isLinked: true,
  sourceScalingUnit: 'per 10x10 room',
  operations: [
    {
      id: 'contain',
      name: 'Set containment',
      flowType: 'prime',
      steps: [{ id: 's-dust', stepType: 'prime' }],
    },
  ],
};

test('linked square-feet work reuses the project square-feet measurement', () => {
  const selected = selectSpaceOperations(
    [floorPhase, demoPhase, dustPhase] as never,
    undefined
  );
  assert.deepEqual(
    deriveScopeMeasurements(selected, 'per square feet', {}).map((row) => row.unit),
    ['square feet']
  );
});

test('included caulking asks for one linear-feet measurement with the authored label', () => {
  const selected = selectSpaceOperations(
    [floorPhase, demoPhase, caulkPhase] as never,
    undefined
  );
  const rows = deriveScopeMeasurements(selected, 'per square feet', {
    'caulk-phase': 'Perimeter to be caulked',
  });
  assert.deepEqual(
    rows.map((row) => row.unit),
    ['square feet', 'linear feet']
  );
  const linear = rows.find((row) => row.unit === 'linear feet');
  assert.equal(linear?.label, 'Perimeter to be caulked');
});

test('prime dust-control steps do not add a room-count measurement', () => {
  const selected = selectSpaceOperations([floorPhase, dustPhase] as never, undefined);
  assert.deepEqual(
    deriveScopeMeasurements(selected, 'per square feet', {}).map((row) => row.unit),
    ['square feet']
  );
});

test('scope save stays blocked until every required measurement is stored', () => {
  const measurements = deriveScopeMeasurements(
    selectSpaceOperations([floorPhase, caulkPhase] as never, undefined),
    'per square feet',
    { 'caulk-phase': 'Perimeter to be caulked' }
  );
  const kitchen = {
    id: 'kitchen',
    space_name: 'Kitchen',
    scale_value: 120,
    scale_unit: 'per square feet',
    sizing_by_unit: { 'per square feet': 120 },
  };
  const missing = findMissingScopeMeasurements([kitchen], () => measurements);
  assert.deepEqual(
    missing.map((row) => ({ unit: row.unit, label: row.label, spaceName: row.spaceName })),
    [{ unit: 'linear feet', label: 'Perimeter to be caulked', spaceName: 'Kitchen' }]
  );

  const complete = findMissingScopeMeasurements(
    [
      {
        ...kitchen,
        sizing_by_unit: { 'per square feet': 120, 'per linear feet': 42 },
      },
    ],
    () => measurements
  );
  assert.equal(complete.length, 0);
});

test('saved run measurements follow stored space choices', () => {
  const phases = [
    {
      ...floorPhase,
      operations: [
        ...floorPhase.operations,
        {
          id: 'caulk',
          name: 'Caulk perimeter',
          flowType: 'if-necessary',
          steps: [{ id: 's2', stepType: 'scaled', scalingUnit: 'per linear feet' }],
        },
      ],
    },
  ];
  const withoutCaulk = savedRunScopeMeasurements(
    phases as never,
    'per square feet',
    { spaceDecisions: { kitchen: { ifNecessaryWork: { floor: [] } } } },
    'kitchen',
    {}
  );
  const withCaulk = savedRunScopeMeasurements(
    phases as never,
    'per square feet',
    { spaceDecisions: { kitchen: { ifNecessaryWork: { floor: ['caulk'] } } } },
    'kitchen',
    { floor: 'Perimeter to be caulked' }
  );
  assert.deepEqual(
    withoutCaulk.map((row) => row.unit),
    ['square feet']
  );
  assert.deepEqual(
    withCaulk.map((row) => row.unit).sort(),
    ['linear feet', 'square feet']
  );
});
