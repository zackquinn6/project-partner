# Content priors audit

Theoretical L/M/H on every step are the priors execution learning blends against until field SoK rises.

## How to audit

1. Open **Project Management → Learning** for the revision.
2. Open the **Content priors** tab.
3. Fix gaps in **Edit Workflow** (`timeEstimation` low / medium / high).

## Programmatic check

`auditDurationPriors(project)` in [`src/utils/executionLearning.ts`](../src/utils/executionLearning.ts) lists missing or all-zero timeEstimation bands.

Publishing prompts when priors are incomplete or learning proposals remain open.
