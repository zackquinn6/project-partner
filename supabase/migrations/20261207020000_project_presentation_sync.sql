-- Linked project presentation (name, description, cover) in the vocab feed + Toolio push RPC.
-- Re-runnable: CREATE OR REPLACE + DROP TRIGGER IF EXISTS.

-- Payload includes cover_image so Toolio can follow catalog covers.
CREATE OR REPLACE FUNCTION public.vocab_term_payload(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key public.vocab_keys%ROWTYPE;
  v_body jsonb;
  v_root public.projects%ROWTYPE;
  v_current public.projects%ROWTYPE;
  v_current_id uuid;
  v_cover text;
BEGIN
  SELECT * INTO v_key FROM public.vocab_keys WHERE public_key = p_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'vocab: unknown key %', p_key;
  END IF;
  IF v_key.removed_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'public_key', v_key.public_key,
      'entity', v_key.entity,
      'parent_public_key', v_key.parent_public_key,
      'removed_at', v_key.removed_at,
      'replaced_by_public_key', v_key.replaced_by_public_key
    );
  END IF;
  IF v_key.entity = 'tool' THEN
    SELECT jsonb_build_object('id', t.id, 'name', t.name, 'category', t.category, 'description', t.description)
      INTO v_body FROM public.tools t WHERE t.public_key = p_key;
  ELSIF v_key.entity = 'material' THEN
    SELECT jsonb_build_object('id', m.id, 'name', m.name, 'category', m.category, 'description', m.description)
      INTO v_body FROM public.materials m WHERE m.public_key = p_key;
  ELSIF v_key.entity = 'tool_variation' THEN
    SELECT jsonb_build_object('id', v.id, 'name', v.name, 'sku', v.sku, 'description', v.description,
                              'core_item_id', v.core_item_id)
      INTO v_body FROM public.tool_variations v WHERE v.public_key = p_key;
  ELSIF v_key.entity = 'material_variation' THEN
    SELECT jsonb_build_object('id', v.id, 'name', v.name, 'sku', v.sku,
                              'material_id', v.material_id)
      INTO v_body FROM public.materials_variants v WHERE v.public_key = p_key;
  ELSIF v_key.entity = 'category' THEN
    SELECT jsonb_build_object('name', c.name) INTO v_body FROM public.project_categories c WHERE c.public_key = p_key;
  ELSE
    SELECT * INTO v_root FROM public.projects WHERE public_key = p_key;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'vocab: key % has no project row', p_key;
    END IF;
    v_current_id := public.vocab_family_current(v_root.id);
    IF v_current_id IS NULL THEN
      v_current := v_root;
    ELSE
      SELECT * INTO v_current FROM public.projects WHERE id = v_current_id;
    END IF;
    v_cover := NULLIF(btrim(COALESCE(v_current.cover_image, v_root.cover_image)), '');
    v_body := jsonb_build_object(
      'id', v_root.id,
      'current_revision_id', v_current_id,
      'name', v_current.name,
      'description', v_current.description,
      'cover_image', v_cover,
      'categories', to_jsonb(v_current.category),
      'tags', to_jsonb(v_current.tags),
      'publish_status', v_current.publish_status,
      'visibility_status', v_current.visibility_status,
      'tools', (SELECT jsonb_agg(jsonb_build_object('term_key', f.term_key, 'role', f.role, 'source', f.source) ORDER BY f.term_key)
                FROM public.project_family_tools f WHERE f.family_key = p_key)
    );
  END IF;
  IF v_body IS NULL THEN
    RAISE EXCEPTION 'vocab: key % has no % row', p_key, v_key.entity;
  END IF;
  RETURN v_body || jsonb_build_object(
    'public_key', p_key,
    'entity', v_key.entity,
    'parent_public_key', v_key.parent_public_key,
    'aliases', (SELECT jsonb_agg(jsonb_build_object('alias', a.alias, 'source', a.source) ORDER BY a.alias)
                FROM public.vocab_aliases a WHERE a.public_key = p_key)
  );
END;
$$;

-- Emit when cover_image changes (in addition to name/description/status fields).
DROP TRIGGER IF EXISTS vocab_projects_after_write ON public.projects;
CREATE TRIGGER vocab_projects_after_write
  AFTER INSERT OR UPDATE OF name, description, cover_image, category, tags, publish_status, visibility_status
  ON public.projects
  FOR EACH ROW EXECUTE FUNCTION public.vocab_projects_after_write();

-- Toolio (and true-up) may push presentation fields onto the family's current revision row.
-- p_fields keys present are applied (null clears description/cover); omitted keys are left alone.
CREATE OR REPLACE FUNCTION public.vocab_update_project_presentation(
  p_key text,
  p_fields jsonb,
  p_updated_by text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key public.vocab_keys%ROWTYPE;
  v_root public.projects%ROWTYPE;
  v_target_id uuid;
  v_name text;
  v_description text;
  v_cover text;
  v_changed boolean := false;
  v_set_cover boolean := false;
  v_next text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'vocab_update_project_presentation is for the project-partner-vocab function'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_key IS NULL OR btrim(p_key) = '' THEN
    RAISE EXCEPTION 'public_key is required';
  END IF;
  IF p_fields IS NULL OR jsonb_typeof(p_fields) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'fields must be a JSON object';
  END IF;
  IF NOT (p_fields ? 'name' OR p_fields ? 'description' OR p_fields ? 'cover_image') THEN
    RAISE EXCEPTION 'At least one of name, description, cover_image is required';
  END IF;

  SELECT * INTO v_key FROM public.vocab_keys WHERE public_key = btrim(p_key);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unknown key %', p_key;
  END IF;
  IF v_key.removed_at IS NOT NULL THEN
    RAISE EXCEPTION 'Key % is removed', p_key;
  END IF;
  IF v_key.entity IS DISTINCT FROM 'project' THEN
    RAISE EXCEPTION 'Key % is %, not a project family', p_key, v_key.entity;
  END IF;

  SELECT * INTO v_root FROM public.projects WHERE public_key = v_key.public_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No project family for key %', p_key;
  END IF;

  v_target_id := public.vocab_family_current(v_root.id);
  IF v_target_id IS NULL THEN
    v_target_id := v_root.id;
  END IF;

  SELECT name, description, cover_image
    INTO v_name, v_description, v_cover
  FROM public.projects
  WHERE id = v_target_id;

  IF p_fields ? 'name' THEN
    v_next := NULLIF(btrim(COALESCE(p_fields->>'name', '')), '');
    IF v_next IS NULL THEN
      RAISE EXCEPTION 'name cannot be empty';
    END IF;
    IF v_next IS DISTINCT FROM v_name THEN
      v_name := v_next;
      v_changed := true;
    END IF;
  END IF;

  IF p_fields ? 'description' THEN
    v_next := NULLIF(btrim(COALESCE(p_fields->>'description', '')), '');
    IF v_next IS DISTINCT FROM NULLIF(btrim(COALESCE(v_description, '')), '') THEN
      v_description := v_next;
      v_changed := true;
    END IF;
  END IF;

  IF p_fields ? 'cover_image' THEN
    v_set_cover := true;
    v_next := NULLIF(btrim(COALESCE(p_fields->>'cover_image', '')), '');
    IF v_next IS DISTINCT FROM NULLIF(btrim(COALESCE(v_cover, '')), '') THEN
      v_cover := v_next;
      v_changed := true;
    END IF;
  END IF;

  IF NOT v_changed THEN
    RETURN jsonb_build_object(
      'public_key', v_key.public_key,
      'updated', false,
      'target_id', v_target_id,
      'updated_by', p_updated_by
    );
  END IF;

  UPDATE public.projects
  SET
    name = v_name,
    description = v_description,
    cover_image = v_cover,
    updated_at = now()
  WHERE id = v_target_id;

  -- Keep family root cover in step when the current revision is a child row.
  IF v_set_cover AND v_target_id IS DISTINCT FROM v_root.id THEN
    UPDATE public.projects
    SET cover_image = v_cover, updated_at = now()
    WHERE id = v_root.id
      AND cover_image IS DISTINCT FROM v_cover;
  END IF;

  RETURN jsonb_build_object(
    'public_key', v_key.public_key,
    'updated', true,
    'target_id', v_target_id,
    'name', v_name,
    'description', v_description,
    'cover_image', v_cover,
    'updated_by', p_updated_by
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vocab_update_project_presentation(text, jsonb, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vocab_update_project_presentation(text, jsonb, text)
  TO service_role;
