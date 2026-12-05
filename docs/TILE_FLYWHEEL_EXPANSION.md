# Expanding the execution flywheel beyond Tile

Tile ships first: P50/P80 blend, strength of knowledge (SoK), buffer fade to actuals, living L/M/H proposals, actuarial occurrence proposals, schedule snapshots, and publish evidence prompts.

Do **not** enable other families until Tile’s loop is proven in production (actuals flowing, proposals reviewed, schedules using blend).

## Checklist to add a family

1. **Gate** - Extend [`src/utils/tileFlywheelScope.ts`](../src/utils/tileFlywheelScope.ts) (or rename to a shared `flywheelScope`) with the new `TemplateFamily`. Keep a single allow-list.
2. **Content priors** - Audit every step for non-empty `timeEstimation` L/M/H, QC methods, PFMEA/rework coverage, and assumptions (same bar as Tile).
3. **Tables** - Either reuse `tile_*` tables renamed to family-agnostic names, or add `family` / `template_family` columns. Prefer one shared schema before a third family.
4. **Min-n SoK** - Confirm sample-size thresholds in [`durationStatistics.ts`](../src/utils/durationStatistics.ts) still make sense for the new vertical’s run volume.
5. **Guarantee / rework** - Family should be guarantee-ready where you claim actuarial quality learning.
6. **Admin UI** - Generalize Tile Execution Flywheel window to pick family.
7. **External data** - Optional Toolio outcome events only after field actuals work for that family.

## Out of scope until expand

- Non-Tile aggregates or blend in the scheduling engine
- Broad public scrape corpora as high-SoK priors
- Silent auto-write of catalog L/M/H without author accept
