import { supabase } from '@/integrations/supabase/client';
import { toolioHomeUrl, toolioProjectUrl } from '@/utils/toolioDeepLinks';

export type ToolioHandoffResult = {
  token: string;
  url: string;
  familyPublicKey: string | null;
};

/**
 * Family public_key for a catalog project: walk revision → root (`parent_project_id ?? id`).
 * Returns null when the family is not keyed for Toolio sync.
 */
export async function resolveRunFamilyPublicKey(
  projectId: string | null | undefined,
): Promise<string | null> {
  if (!projectId) return null;

  const { data, error } = await supabase
    .from('projects')
    .select('id, parent_project_id, public_key')
    .eq('id', projectId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const rootId = data.parent_project_id ?? data.id;
  if (rootId === data.id) {
    return typeof data.public_key === 'string' && data.public_key.trim() !== ''
      ? data.public_key
      : null;
  }

  const { data: root, error: rootError } = await supabase
    .from('projects')
    .select('public_key')
    .eq('id', rootId)
    .maybeSingle();

  if (rootError) throw rootError;
  return typeof root?.public_key === 'string' && root.public_key.trim() !== ''
    ? root.public_key
    : null;
}

/**
 * Mints a handoff via toolio-account and returns the Toolio URL (project when keyed, else home).
 */
export async function createToolioRentalHandoff(projectRunId: string): Promise<ToolioHandoffResult> {
  const { data, error } = await supabase.functions.invoke<{
    token?: string;
    url?: string;
    family_public_key?: string | null;
    error?: string;
  }>('toolio-account', {
    body: { action: 'create_rental_handoff', project_run_id: projectRunId },
  });

  if (error) throw error;
  if (!data?.token || !data?.url) {
    throw new Error(data?.error ?? 'Could not create Toolio rental handoff');
  }

  return {
    token: data.token,
    url: data.url,
    familyPublicKey:
      typeof data.family_public_key === 'string' && data.family_public_key.trim() !== ''
        ? data.family_public_key
        : null,
  };
}

/** Opens Toolio for an active run with handoff attribution when a run id is present. */
export async function openToolioForProjectRun(options: {
  projectRunId?: string | null;
  projectId?: string | null;
}): Promise<void> {
  const runId = options.projectRunId?.trim();
  if (runId) {
    try {
      const handoff = await createToolioRentalHandoff(runId);
      window.open(handoff.url, '_blank', 'noopener,noreferrer');
      return;
    } catch (err) {
      // Guests / unauthenticated sessions cannot mint handoffs; still open the keyed project.
      console.warn('Toolio handoff unavailable; opening without attribution', err);
    }
  }

  const familyKey = await resolveRunFamilyPublicKey(options.projectId);
  const url = familyKey ? toolioProjectUrl(familyKey) : toolioHomeUrl();
  window.open(url, '_blank', 'noopener,noreferrer');
}
