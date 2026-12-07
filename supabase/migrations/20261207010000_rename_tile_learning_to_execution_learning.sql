-- Rename Tile-branded execution learning tables to family-agnostic names.

ALTER TABLE IF EXISTS public.tile_step_duration_actuals RENAME TO step_duration_actuals;
ALTER TABLE IF EXISTS public.tile_step_duration_stats RENAME TO step_duration_stats;
ALTER TABLE IF EXISTS public.tile_schedule_estimate_snapshots RENAME TO schedule_estimate_snapshots;
ALTER TABLE IF EXISTS public.tile_learning_proposals RENAME TO learning_proposals;

-- Rename indexes that still carry tile_ prefixes (ignore if already renamed with table)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'tile_step_duration_actuals_template_step_idx') THEN
    ALTER INDEX public.tile_step_duration_actuals_template_step_idx RENAME TO step_duration_actuals_template_step_idx;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'tile_step_duration_actuals_run_idx') THEN
    ALTER INDEX public.tile_step_duration_actuals_run_idx RENAME TO step_duration_actuals_run_idx;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'tile_schedule_estimate_snapshots_run_idx') THEN
    ALTER INDEX public.tile_schedule_estimate_snapshots_run_idx RENAME TO schedule_estimate_snapshots_run_idx;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'tile_learning_proposals_open_idx') THEN
    ALTER INDEX public.tile_learning_proposals_open_idx RENAME TO learning_proposals_open_idx;
  END IF;
END $$;
