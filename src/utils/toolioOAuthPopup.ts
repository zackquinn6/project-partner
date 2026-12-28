/** `window.open` name for the Toolio OAuth popup - survives cross-origin redirects. */
export const TOOLIO_OAUTH_WINDOW_NAME = 'toolio-oauth';

/**
 * Same-origin channel from the OAuth popup to the opener.
 * Survives COOP clearing `window.opener` after Toolio/Google redirects (postMessage cannot).
 */
export const TOOLIO_OAUTH_CHANNEL = 'pp_toolio_oauth_channel';

/**
 * localStorage key for the same handshake. `storage` events fire in other same-origin
 * windows when this changes, which still works after COOP severs `window.opener`.
 */
export const TOOLIO_OAUTH_RESULT_KEY = 'pp_toolio_oauth_result';

/** postMessage / BroadcastChannel payload type from the Toolio OAuth popup. */
export const TOOLIO_OAUTH_MESSAGE = 'pp_toolio_oauth' as const;

export type ToolioOauthMessage =
  | { type: typeof TOOLIO_OAUTH_MESSAGE; status: 'done' }
  | { type: typeof TOOLIO_OAUTH_MESSAGE; status: 'error'; error: string };

type ToolioOauthStoredResult = ToolioOauthMessage & { t: number };

const TOOLIO_SIGN_IN_PENDING_KEY = 'pp_toolio_sign_in_pending';

/** True when this browsing context is the Toolio sign-in popup (not the opener). */
export function isToolioOAuthPopupWindow(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.name === TOOLIO_OAUTH_WINDOW_NAME) return true;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('toolio_popup') === '1') return true;
    // Allowlist redirects sometimes drop toolio_popup. A named popup or a pending
    // sign-in plus an auth code still belongs in the callback shell, not the app.
    if (params.get('code') && sessionStorage.getItem(TOOLIO_SIGN_IN_PENDING_KEY) && window.opener) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function parseStoredResult(raw: string | null): ToolioOauthMessage | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ToolioOauthStoredResult;
    if (!parsed || parsed.type !== TOOLIO_OAUTH_MESSAGE) return null;
    if (parsed.status === 'error') {
      return { type: TOOLIO_OAUTH_MESSAGE, status: 'error', error: parsed.error };
    }
    if (parsed.status === 'done') {
      return { type: TOOLIO_OAUTH_MESSAGE, status: 'done' };
    }
    return null;
  } catch {
    return null;
  }
}

/** Read and clear a Toolio OAuth result written by the popup (same-origin storage handshake). */
export function consumeToolioOAuthStoredResult(): ToolioOauthMessage | null {
  try {
    const message = parseStoredResult(localStorage.getItem(TOOLIO_OAUTH_RESULT_KEY));
    localStorage.removeItem(TOOLIO_OAUTH_RESULT_KEY);
    return message;
  } catch {
    return null;
  }
}

/** Notify the opener that Toolio OAuth finished (storage + BroadcastChannel; opener postMessage is best-effort). */
export function notifyToolioOAuthOpener(message: ToolioOauthMessage): void {
  try {
    const payload: ToolioOauthStoredResult = { ...message, t: Date.now() };
    localStorage.setItem(TOOLIO_OAUTH_RESULT_KEY, JSON.stringify(payload));
  } catch {
    // Storage blocked; BroadcastChannel / session sync may still work.
  }
  try {
    const channel = new BroadcastChannel(TOOLIO_OAUTH_CHANNEL);
    channel.postMessage(message);
    channel.close();
  } catch {
    // BroadcastChannel unavailable; fall through.
  }
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(message, window.location.origin);
      window.opener.focus();
    }
  } catch {
    // Opener may be cross-origin-isolated after the OAuth hop; session still syncs via storage.
  }
}
