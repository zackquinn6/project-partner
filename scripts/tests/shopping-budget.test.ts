import assert from 'node:assert/strict';
import test from 'node:test';

const { computeMaterialQuantity } = await import('../../src/utils/materialQuantity');
const {
  buildShoppingRollup,
  mergeRowOverrides,
  readShoppingPreferences,
  selectedShoppingChoice,
  shoppingRowIsOrdered,
  shoppingSummaryCounts,
} = await import('../../src/utils/shoppingRollup');
const {
  budgetLinesHaveMissingPrices,
  calculateLineAmount,
  sumCalculatedTarget,
} = await import('../../src/utils/projectBudget');

function runWithItems(materials: unknown[], tools: unknown[] = []) {
  return {
    id: 'run-1',
    phases: [
      {
        id: 'phase-1',
        name: 'Install',
        operations: [
          {
            id: 'op-1',
            name: 'Set tile',
            flowType: 'prime',
            steps: [
              {
                id: 'step-1',
                step: 'Set tile',
                materials,
                tools,
              },
            ],
          },
        ],
      },
      {
        id: 'phase-2',
        name: 'Install again',
        operations: [
          {
            id: 'op-2',
            name: 'Finish',
            flowType: 'prime',
            steps: [
              {
                id: 'step-2',
                step: 'Finish',
                materials: materials.map((item, index) => ({
                  ...(item as Record<string, unknown>),
                  id: `${(item as { id: string }).id}-b${index}`,
                })),
                tools: tools.map((item, index) => ({
                  ...(item as Record<string, unknown>),
                  id: `${(item as { id: string }).id}-b${index}`,
                })),
              },
            ],
          },
        ],
      },
    ],
  } as any;
}

const emptyPrefs = {
  materialRiskLevel: null,
  qualityTierPreference: null,
  selectedAlternatives: {},
  unitPrices: {},
  quantityOverrides: {},
  customItems: [],
  orderedItemIds: [],
};

test('shopping rollup groups by library id and keeps original item ids', () => {
  const run = runWithItems(
    [
      {
        id: 'mat-1',
        library_id: 'lib-tile',
        name: 'Floor Tile',
        unit: 'sq ft',
        quantity: 1,
      },
    ],
    [
      {
        id: 'tool-1',
        library_id: 'lib-saw',
        name: 'Tile Saw',
        quantity: 1,
      },
    ],
  );
  const rollup = buildShoppingRollup({
    run,
    measurements: { sizingByUnit: { 'per square feet': 120 }, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map(),
    preferences: emptyPrefs,
  });
  assert.equal(rollup.materials.length, 1);
  assert.equal(rollup.tools.length, 1);
  assert.deepEqual(rollup.materials[0].originalItemIds.sort(), ['mat-1', 'mat-1-b0']);
  assert.equal(rollup.tools[0].quantity, 1);
  assert.equal(shoppingRowIsOrdered(rollup.materials[0], new Set(['mat-1'])), true);
});

test('alternatives stay nested and only the selected option is counted', () => {
  const run = {
    id: 'run-1',
    phases: [
      {
        id: 'phase-1',
        name: 'Install',
        operations: [
          {
            id: 'op-1',
            name: 'Set tile',
            steps: [
              {
                id: 'step-1',
                step: 'Set tile',
                materials: [
                  {
                    id: 'spacer',
                    library_id: 'lib-spacer',
                    name: 'Tile Spacer Pack',
                    unit: 'pack',
                    quantity: 2,
                  },
                  {
                    id: 'clip',
                    library_id: 'lib-clip',
                    name: 'Tile Leveling Clip',
                    unit: 'pack',
                    quantity: 3,
                    parentId: 'spacer',
                  },
                ],
                tools: [],
              },
            ],
          },
        ],
      },
    ],
  } as any;
  const primary = buildShoppingRollup({
    run,
    measurements: { sizingByUnit: {}, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map(),
    preferences: emptyPrefs,
  });
  assert.equal(primary.materials.length, 1);
  assert.equal(primary.materials[0].alternatives.length, 1);
  assert.equal(selectedShoppingChoice(primary.materials[0]).name, 'Tile Spacer Pack');
  assert.equal(selectedShoppingChoice(primary.materials[0]).quantity, 2);

  const switched = buildShoppingRollup({
    run,
    measurements: { sizingByUnit: {}, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map(),
    preferences: {
      ...emptyPrefs,
      selectedAlternatives: { [primary.materials[0].id]: primary.materials[0].alternatives[0].id },
    },
  });
  assert.equal(selectedShoppingChoice(switched.materials[0]).name, 'Tile Leveling Clip');
  assert.equal(selectedShoppingChoice(switched.materials[0]).quantity, 3);

  const overridden = buildShoppingRollup({
    run,
    measurements: { sizingByUnit: {}, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map(),
    preferences: {
      ...emptyPrefs,
      selectedAlternatives: { [primary.materials[0].id]: primary.materials[0].alternatives[0].id },
      quantityOverrides: { [primary.materials[0].id]: 7 },
    },
  });
  assert.equal(selectedShoppingChoice(overridden.materials[0]).quantity, 7);
  assert.equal(selectedShoppingChoice(overridden.materials[0]).quantityOverridden, true);
  assert.equal(overridden.materials[0].quantity, 2);
});

test('a buy quantity replaces the calculated one until it is cleared', () => {
  const run = runWithItems([
    { id: 'mat-1', library_id: 'lib-chalk', name: 'Marking Chalk', unit: 'bottle', quantity: 1 },
  ]);
  const build = (quantityOverrides: Record<string, number>) =>
    buildShoppingRollup({
      run,
      measurements: { sizingByUnit: {}, missingUnits: [] },
      materialLibrary: new Map(),
      toolPrices: new Map(),
      toolCoreIds: new Map(),
      preferences: { ...emptyPrefs, quantityOverrides },
    }).materials[0];

  const calculated = build({});
  const set = mergeRowOverrides({}, { [calculated.id]: 9 });
  assert.equal(build(set).quantity, 9);
  assert.equal(build(set).quantityOverridden, true);

  const cleared = build(mergeRowOverrides(set, { [calculated.id]: null }));
  assert.equal(cleared.quantity, calculated.quantity);
  assert.equal(cleared.quantityOverridden, false);
});

test('a homeowner price leaves the catalog price as it was', () => {
  const run = runWithItems([
    { id: 'mat-1', library_id: 'lib-chalk', name: 'Marking Chalk', unit: 'bottle', quantity: 1 },
  ]);
  const build = (unitPrices: Record<string, number>) =>
    buildShoppingRollup({
      run,
      measurements: { sizingByUnit: {}, missingUnits: [] },
      materialLibrary: new Map([
        [
          'lib-chalk',
          { unit: 'bottle', coveragePerUnit: null, coverageUnit: null, wasteFactor: null, packSize: null, unitPrice: 5 },
        ],
      ]),
      toolPrices: new Map(),
      toolCoreIds: new Map(),
      preferences: { ...emptyPrefs, unitPrices },
    }).materials[0];

  const catalog = build({});
  assert.equal(catalog.unitPrice, 5);
  assert.equal(catalog.catalogUnitPrice, 5);

  const priced = build({ [catalog.id]: 8 });
  assert.equal(priced.unitPrice, 8);
  assert.equal(priced.catalogUnitPrice, 5);
});

test('custom items join the list with their saved quantity and price', () => {
  const preferences = readShoppingPreferences({
    orderedItems: [],
    unitPrices: { 'custom:1': 12.5 },
    quantityOverrides: { 'custom:1': 4 },
    customItems: [
      { id: 'custom:1', kind: 'material', name: 'Floor Paper', unit: 'roll' },
      { id: 'custom:2', kind: 'tool', name: 'Knee Pads', unit: null },
    ],
  });
  const rollup = buildShoppingRollup({
    run: runWithItems([]),
    measurements: { sizingByUnit: {}, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map(),
    preferences,
  });
  assert.equal(rollup.listedItemCount, 2);
  assert.equal(rollup.materials[0].quantity, 4);
  assert.equal(rollup.materials[0].unitPrice, 12.5);
  assert.equal(rollup.materials[0].isCustom, true);
  assert.equal(rollup.tools[0].quantity, null);
  assert.match(String(rollup.tools[0].quantityError), /Knee Pads/);
});

test('tile waste aggregates before package rounding and chalk stays at stated quantity', () => {
  const tile = computeMaterialQuantity({
    materialName: 'Floor Tile',
    lineQuantities: [1],
    material: {
      unit: 'sq ft',
      coveragePerUnit: 1,
      coverageUnit: 'per square feet',
      wasteFactor: 0.1,
      packSize: null,
    },
    materialRiskLevel: null,
    sizingByUnit: { 'per square feet': 120 },
  });
  assert.equal(tile.neededQuantity, 132);
  assert.equal(tile.buyQuantity, 132);

  const mortar = computeMaterialQuantity({
    materialName: 'Tile Thinset Mortar',
    lineQuantities: [1, 1],
    material: {
      unit: 'bag',
      coveragePerUnit: 75,
      coverageUnit: 'per square feet',
      wasteFactor: 0.1,
      packSize: 1,
    },
    materialRiskLevel: null,
    sizingByUnit: { 'per square feet': 120 },
  });
  assert.equal(Number(mortar.neededQuantity.toFixed(2)), 1.76);
  assert.equal(mortar.buyQuantity, 2);

  const chalk = computeMaterialQuantity({
    materialName: 'Marking Chalk',
    lineQuantities: [1],
    material: {
      unit: 'bottle',
      coveragePerUnit: null,
      coverageUnit: null,
      wasteFactor: null,
      packSize: null,
    },
    materialRiskLevel: 'contingency-on-everything',
    sizingByUnit: { 'per square feet': 120 },
  });
  assert.equal(chalk.buyQuantity, 1);
});

test('unknown budget prices stay null and make the total incomplete', () => {
  assert.equal(calculateLineAmount(null, 2), null);
  assert.equal(calculateLineAmount(4.5, 2), 9);
  const lines = [
    { selected_unit_cost: 10, quantity: 2, calculated_amount: 20 },
    { selected_unit_cost: null, quantity: 1, calculated_amount: null },
  ];
  assert.equal(sumCalculatedTarget(lines), 20);
  assert.equal(budgetLinesHaveMissingPrices(lines), true);
});

test('shopping summary counts listed and ordered rows separately', () => {
  const run = runWithItems([
    {
      id: 'mat-1',
      library_id: 'lib-chalk',
      name: 'Marking Chalk',
      unit: 'bottle',
      quantity: 1,
    },
  ]);
  const rollup = buildShoppingRollup({
    run,
    measurements: { sizingByUnit: {}, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map(),
    preferences: emptyPrefs,
  });
  const counts = shoppingSummaryCounts(rollup, new Set([rollup.materials[0].id]));
  assert.equal(counts.listedItemCount, 1);
  assert.equal(counts.orderedItemCount, 1);
});

test('a tool named without a size shares the row of the size on the list', () => {
  const run = runWithItems([], [
    { id: 'tape-any', library_id: 'core-tape', name: 'Tape Measure', quantity: 1 },
    { id: 'tape-25', library_id: 'size-25', name: 'Tape Measure 25 Ft', quantity: 1 },
    { id: 'tape-100', library_id: 'size-100', name: 'Tape Measure 100 Ft', quantity: 1, parentId: 'tape-25' },
  ]);
  const rollup = buildShoppingRollup({
    run,
    measurements: { sizingByUnit: {}, missingUnits: [] },
    materialLibrary: new Map(),
    toolPrices: new Map(),
    toolCoreIds: new Map([['size-25', 'core-tape'], ['size-100', 'core-tape']]),
    preferences: emptyPrefs,
  });
  assert.deepEqual(rollup.tools.map((row) => row.name), ['Tape Measure 25 Ft']);
  assert.equal(rollup.tools[0].quantity, 1);
  assert.ok(rollup.tools[0].originalItemIds.includes('tape-any'));
  assert.deepEqual(rollup.tools[0].alternatives.map((item) => item.name), ['Tape Measure 100 Ft']);
});
