-- pfmea_requirement was never loaded by Stage 1 or opened in the rules UI.
-- Keep rule targets limited to failure modes and register risks.

DELETE FROM public.project_risk_rules
WHERE target_kind = 'pfmea_requirement';

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT con.conname
  INTO constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'project_risk_rules'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) ILIKE '%target_kind%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.project_risk_rules DROP CONSTRAINT %I', constraint_name);
  END IF;

  ALTER TABLE public.project_risk_rules
    ADD CONSTRAINT project_risk_rules_target_kind_check
    CHECK (target_kind IN ('pfmea_failure_mode', 'template_risk'));
END $$;
