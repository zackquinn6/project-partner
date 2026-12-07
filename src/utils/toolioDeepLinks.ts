/** Toolio rentals storefront origin (catalog-keyed project and rental pages). */
export const TOOLIO_RENTALS_ORIGIN = 'https://rent.toolio.us';

/** sessionStorage flag: open Admin → Toolio Sync after "Approve in Project Partner". */
export const PP_OPEN_TOOLIO_SYNC_KEY = 'pp_open_toolio_sync';

export function markOpenToolioSync(): void {
  try {
    sessionStorage.setItem(PP_OPEN_TOOLIO_SYNC_KEY, '1');
  } catch {
    // Private mode / blocked storage: location state/query remain the fallback.
  }
}

export function consumeOpenToolioSync(): boolean {
  try {
    if (sessionStorage.getItem(PP_OPEN_TOOLIO_SYNC_KEY) !== '1') return false;
    sessionStorage.removeItem(PP_OPEN_TOOLIO_SYNC_KEY);
    return true;
  } catch {
    return false;
  }
}

export function hasOpenToolioSyncIntent(): boolean {
  try {
    return sessionStorage.getItem(PP_OPEN_TOOLIO_SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

type HandoffOptions = {
  handoff?: string | null;
};

function withHandoff(url: URL, options?: HandoffOptions): string {
  const token = options?.handoff?.trim();
  if (token) url.searchParams.set('pp_handoff', token);
  return url.toString();
}

/** Matching Toolio guided project for a synced Project Partner family key. */
export function toolioProjectUrl(familyKey: string, options?: HandoffOptions): string {
  const key = familyKey.trim();
  if (!key) throw new Error('familyKey is required');
  return withHandoff(new URL(`${TOOLIO_RENTALS_ORIGIN}/projects/${encodeURIComponent(key)}`), options);
}

/** Matching Toolio rental PDP for a synced tool (or material) key. */
export function toolioRentalUrl(toolKey: string, options?: HandoffOptions): string {
  const key = toolKey.trim();
  if (!key) throw new Error('toolKey is required');
  return withHandoff(new URL(`${TOOLIO_RENTALS_ORIGIN}/rentals/${encodeURIComponent(key)}`), options);
}

/** Toolio rentals home when the run has no synced family key. */
export function toolioHomeUrl(options?: HandoffOptions): string {
  return withHandoff(new URL(TOOLIO_RENTALS_ORIGIN), options);
}
