import assert from 'node:assert/strict';
import test from 'node:test';

const {
  formatRiskPossibleExpense,
  groupRisksByPhase,
  mergeAuthoredDuplicateRisks,
  resolveCurrentRiskRadarPhaseId,
  indexRunPhaseSteps,
  riskBudgetImpactForRanking,
} = await import('../../src/utils/riskRadarGrouping');

test('possible expenses keep the stored low and high amounts', () => {
  assert.equal(
    formatRiskPossibleExpense({ budget_impact_low: 0, budget_impact_high: 250 }),
    '$0-$250 possible expense'
  );
  assert.equal(
    formatRiskPossibleExpense({ budget_impact_low: 100, budget_impact_high: 100 }),
    '$100 possible expense'
  );
  assert.equal(formatRiskPossibleExpense({ budget_impact_low: null, budget_impact_high: null }), null);
  assert.equal(
    riskBudgetImpactForRanking({ budget_impact_low: 0, budget_impact_high: 0 }),
    0
  );
});

test('authored duplicates merge only on the same step and keep both handling lists', () => {
  const register = {
    id: 'reg-1',
    risk: 'Membrane voids',
    source: 'register' as const,
    template_risk_id: 'tmpl-1',
    operation_step_id: 'step-a',
    action_priority: 'M' as const,
    mitigation_actions: [{ action: 'Lift a corner', completed: false }],
  };
  const pfmea = {
    id: 'pf-1',
    risk: 'May miss membrane bond',
    source: 'pfmea' as const,
    template_risk_id: 'fm-1',
    operation_step_id: 'step-a',
    action_priority: 'H' as const,
    mitigation_actions: [{ action: 'Sound the field', completed: false }],
  };
  const otherStep = {
    ...pfmea,
    id: 'pf-2',
    operation_step_id: 'step-b',
  };

  const merged = mergeAuthoredDuplicateRisks(
    [register, pfmea],
    new Map([['tmpl-1', 'fm-1']])
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'reg-1');
  assert.deepEqual(
    merged[0].mitigation_actions?.map((action) => action.action),
    ['Lift a corner', 'Sound the field']
  );

  const unmerged = mergeAuthoredDuplicateRisks(
    [register, otherStep],
    new Map([['tmpl-1', 'fm-1']])
  );
  assert.equal(unmerged.length, 2);
});

test('phase groups put the current phase first and keep project-wide risks', () => {
  const phasesJson = [
    {
      id: 'prep',
      name: 'Prepare subfloor',
      operations: [{ id: 'op-1', steps: [{ id: 'step-a' }] }],
    },
    {
      id: 'install',
      name: 'Install',
      operations: [{ id: 'op-2', steps: [{ id: 'step-b' }] }],
    },
  ];
  const indexed = indexRunPhaseSteps(phasesJson);
  const current = resolveCurrentRiskRadarPhaseId({
    phases: indexed.phases,
    phaseIdByStepId: indexed.phaseIdByStepId,
    currentPhaseId: null,
    currentStepId: null,
    completedSteps: ['step-a'],
    rawPhases: phasesJson,
  });
  assert.equal(current, 'install');

  const groups = groupRisksByPhase(
    [
      {
        id: 'wide',
        risk: 'Budget tracking gets lost',
        operation_step_id: null,
        action_priority: 'M',
        severity: 'medium',
      },
      {
        id: 'prep-high',
        risk: 'Soft subfloor',
        operation_step_id: 'step-a',
        action_priority: 'H',
        severity: 'high',
      },
      {
        id: 'install-low',
        risk: 'Haze remains',
        operation_step_id: 'step-b',
        action_priority: 'L',
        severity: 'low',
      },
    ],
    indexed.phases,
    indexed.phaseIdByStepId,
    current
  );

  assert.deepEqual(
    groups.map((group) => group.key),
    ['install', 'project-wide', 'prep']
  );
  assert.equal(groups[0].low[0].id, 'install-low');
  assert.equal(groups[1].medium[0].id, 'wide');
  assert.equal(groups[2].high[0].id, 'prep-high');
});
