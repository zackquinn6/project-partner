-- Light structured tags on after-action reviews for Tile actuarial feeds.
ALTER TABLE public.after_action_reviews
  ADD COLUMN IF NOT EXISTS learning_tags text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.after_action_reviews.learning_tags IS
  'Structured miss tags: schedule_miss, quality_miss, missing_tool, unclear_instructions';
