-- A new template revision keeps which linked phases are optional.
-- Without this, every phase marked by project_phases.linked_flow_type becomes required
-- the first time its project is revised.
--
-- Edits the live definition so nothing newer than the repo is overwritten. Grants are kept.

DO $$
DECLARE
  v_definition text;
  v_columns_pattern constant text := 'source_phase_id,(\s*)structure_key(\s*)\) VALUES \((\s*)v_new_phase_id,';
  v_values_pattern constant text := 'v_source_phase_id,(\s*)r_phase\.structure_key(\s*)\);';
BEGIN
  v_definition := pg_get_functiondef(
    'public.copy_draft_revision_workflow_internal(uuid, uuid)'::regprocedure
  );

  IF position('linked_flow_type' IN v_definition) > 0 THEN
    RAISE EXCEPTION 'copy_draft_revision_workflow_internal already mentions linked_flow_type';
  END IF;
  IF regexp_count(v_definition, v_columns_pattern) <> 1
    OR regexp_count(v_definition, v_values_pattern) <> 1 THEN
    RAISE EXCEPTION 'copy_draft_revision_workflow_internal does not have the expected phase insert';
  END IF;

  v_definition := regexp_replace(
    v_definition,
    v_columns_pattern,
    'source_phase_id,\1linked_flow_type,\1structure_key\2) VALUES (\3v_new_phase_id,'
  );
  -- A phase linked to its own project becomes a local copy, which keeps its own flow types.
  v_definition := regexp_replace(
    v_definition,
    v_values_pattern,
    'v_source_phase_id,\1CASE WHEN v_is_incorporated THEN r_phase.linked_flow_type END,\1r_phase.structure_key\2);'
  );

  EXECUTE v_definition;
END;
$$;
