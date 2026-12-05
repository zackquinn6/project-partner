# Tile content priors audit

Theoretical L/M/H, PFMEA, rework, assumptions, and QC are the priors the Tile flywheel blends against until field SoK rises.

## How to audit

1. Open **Admin → Tile Execution Flywheel**.
2. Select the Tile family root.
3. Open the **Content priors** tab.
4. Fix gaps in **Edit Workflow** (timeEstimation low/medium/high on every step).
5. Confirm reliability bundles still apply (see [RISK_ENGINE.md](RISK_ENGINE.md) §9a and [SUCCESS_GUARANTEE.md](SUCCESS_GUARANTEE.md)).

## Programmatic check

`auditTileDurationPriors(project)` in [`src/utils/tileDurationFlywheel.ts`](../src/utils/tileDurationFlywheel.ts) lists:

- Steps missing `timeEstimation.variableTime`
- Steps where L, M, and H are all zero

Publishing a Tile project to production prompts when priors are incomplete or learning proposals are still open.

## Infrastructure tied to content

| Prior | Used by |
|-------|---------|
| L/M/H timeEstimation | Blend → living buckets / P50/P80 |
| Rework events on steps | Actuarial occurrence proposals |
| Assumptions / rework paths | Guarantee readiness (existing) |
| QC gates | Execution reliability (existing) |
