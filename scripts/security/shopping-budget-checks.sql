-- Read-only checks for shopping budget columns and source constraint.
DO $test$
DECLARE
  source_def text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'project_run_budget_lines'
      AND column_name = 'shopping_item_key'
  ) THEN
    RAISE EXCEPTION 'shopping_item_key is missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'project_run_budget_lines'
      AND column_name = 'selected_unit_cost' AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION 'selected_unit_cost must allow null for unknown prices';
  END IF;
  SELECT pg_get_constraintdef(oid) INTO source_def
  FROM pg_constraint
  WHERE conname = 'project_run_budget_lines_source_check';
  IF source_def IS NULL OR position('shopping' in source_def) = 0 THEN
    RAISE EXCEPTION 'budget source constraint must allow shopping';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'project_run_budget_lines' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'project_run_budget_lines must keep RLS enabled';
  END IF;
  RAISE NOTICE 'Shopping budget schema checks passed';
END;
$test$;
