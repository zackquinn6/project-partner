# Execution learning (Project Management)

Duration SoK / P50/P80 health, actuarial occurrence proposals, and content-prior audit live in **Project Management → Learning** (and occurrence proposals also in **PFMEA**). They apply to all catalog projects, not a Tile-only admin tool.

## Where to work

1. Open **Admin → Project Management**.
2. On a revision, click **Learning** for duration health, open proposals (including duration buckets), and content priors.
3. Open **PFMEA** for actuarial **occurrence** proposals next to field-evidence contradictions. Accept writes the proposed score onto a cause on that step.

## Publish

Publishing to production prompts when content priors are incomplete or learning proposals are still open. Review them under Project Management → Learning.

## Data

Tables (family-agnostic): `step_duration_actuals`, `step_duration_stats`, `schedule_estimate_snapshots`, `learning_proposals`.

Utils: [`src/utils/executionLearning.ts`](../src/utils/executionLearning.ts), [`src/utils/executionLearningScope.ts`](../src/utils/executionLearningScope.ts), [`src/utils/durationStatistics.ts`](../src/utils/durationStatistics.ts).

Learning activates for any catalog-backed project run (`projectId` present).
