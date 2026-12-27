-- Emotional design schema: per-space quality concern, last-chance QC,
-- photo roles, contractor phase sign-off. Idempotent. ASCII only.

ALTER TABLE public.project_run_spaces
  ADD COLUMN IF NOT EXISTS quality_concern text;

ALTER TABLE public.project_run_spaces
  DROP CONSTRAINT IF EXISTS project_run_spaces_quality_concern_chk;

ALTER TABLE public.project_run_spaces
  ADD CONSTRAINT project_run_spaces_quality_concern_chk
  CHECK (
    quality_concern IS NULL
    OR quality_concern IN ('good', 'great', 'professional')
  );

ALTER TABLE public.operation_steps
  ADD COLUMN IF NOT EXISTS last_chance_to_fix boolean NOT NULL DEFAULT false;

ALTER TABLE public.project_run_photos
  ADD COLUMN IF NOT EXISTS photo_role text;

ALTER TABLE public.project_run_photos
  DROP CONSTRAINT IF EXISTS project_run_photos_photo_role_chk;

ALTER TABLE public.project_run_photos
  ADD CONSTRAINT project_run_photos_photo_role_chk
  CHECK (
    photo_role IS NULL
    OR photo_role IN ('before', 'after', 'progress')
  );

ALTER TABLE public.contractor_phase_assignments
  ADD COLUMN IF NOT EXISTS signed_off_at timestamptz;

ALTER TABLE public.contractor_phase_assignments
  ADD COLUMN IF NOT EXISTS signed_off_by uuid REFERENCES auth.users (id);

ALTER TABLE public.contractor_phase_assignments
  ADD COLUMN IF NOT EXISTS proof_photo_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE OR REPLACE FUNCTION public.stamp_last_chance_to_fix_on_phases(p_phases jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_phases jsonb := coalesce(p_phases, '[]'::jsonb);
  v_phase jsonb;
  v_op jsonb;
  v_step jsonb;
  v_phases_out jsonb := '[]'::jsonb;
  v_ops_out jsonb;
  v_steps_out jsonb;
  v_flag boolean;
  v_step_id uuid;
BEGIN
  IF jsonb_typeof(v_phases) <> 'array' THEN
    RETURN p_phases;
  END IF;

  FOR v_phase IN SELECT value FROM jsonb_array_elements(v_phases)
  LOOP
    v_ops_out := '[]'::jsonb;
    IF jsonb_typeof(v_phase -> 'operations') = 'array' THEN
      FOR v_op IN SELECT value FROM jsonb_array_elements(v_phase -> 'operations')
      LOOP
        v_steps_out := '[]'::jsonb;
        IF jsonb_typeof(v_op -> 'steps') = 'array' THEN
          FOR v_step IN SELECT value FROM jsonb_array_elements(v_op -> 'steps')
          LOOP
            BEGIN
              v_step_id := (v_step ->> 'id')::uuid;
            EXCEPTION WHEN invalid_text_representation THEN
              v_step_id := NULL;
            END;
            v_flag := false;
            IF v_step_id IS NOT NULL THEN
              SELECT os.last_chance_to_fix
              INTO v_flag
              FROM public.operation_steps os
              WHERE os.id = v_step_id;
              IF NOT FOUND THEN
                v_flag := coalesce((v_step ->> 'lastChanceToFix')::boolean, false);
              END IF;
            END IF;
            v_steps_out := v_steps_out || jsonb_build_array(
              v_step || jsonb_build_object('lastChanceToFix', coalesce(v_flag, false))
            );
          END LOOP;
        END IF;
        v_ops_out := v_ops_out || jsonb_build_array(
          v_op || jsonb_build_object('steps', v_steps_out)
        );
      END LOOP;
    END IF;
    v_phases_out := v_phases_out || jsonb_build_array(
      v_phase || jsonb_build_object('operations', v_ops_out)
    );
  END LOOP;

  RETURN v_phases_out;
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_last_chance_to_fix_on_phases(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stamp_last_chance_to_fix_on_phases(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stamp_last_chance_to_fix_on_phases(jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.project_runs_stamp_last_chance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.phases IS NOT NULL THEN
    NEW.phases := public.stamp_last_chance_to_fix_on_phases(NEW.phases);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS project_runs_stamp_last_chance ON public.project_runs;
CREATE TRIGGER project_runs_stamp_last_chance
  BEFORE INSERT OR UPDATE OF phases ON public.project_runs
  FOR EACH ROW
  EXECUTE PROCEDURE public.project_runs_stamp_last_chance();

CREATE OR REPLACE FUNCTION public.projects_stamp_last_chance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.phases IS NOT NULL THEN
    NEW.phases := public.stamp_last_chance_to_fix_on_phases(NEW.phases);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS projects_stamp_last_chance ON public.projects;
CREATE TRIGGER projects_stamp_last_chance
  BEFORE INSERT OR UPDATE OF phases ON public.projects
  FOR EACH ROW
  EXECUTE PROCEDURE public.projects_stamp_last_chance();

CREATE OR REPLACE FUNCTION public.stamp_project_run_last_chance(p_run_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  UPDATE public.project_runs pr
  SET phases = public.stamp_last_chance_to_fix_on_phases(pr.phases)
  WHERE pr.id = p_run_id
    AND (
      pr.user_id = auth.uid()
      OR coalesce(public.is_caller_admin(), false)
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project run not found';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.stamp_project_run_last_chance(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stamp_project_run_last_chance(uuid) TO authenticated;

UPDATE public.projects
SET phases = public.stamp_last_chance_to_fix_on_phases(phases)
WHERE phases IS NOT NULL;

UPDATE public.project_runs
SET phases = public.stamp_last_chance_to_fix_on_phases(phases)
WHERE phases IS NOT NULL;
