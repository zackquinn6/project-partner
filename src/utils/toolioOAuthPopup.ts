/** `window.open` name for the Toolio OAuth popup - survives cross-origin redirects. */
export const TOOLIO_OAUTH_WINDOW_NAME = 'toolio-oauth';

/**
 * Same-origin channel from the OAuth popup to the opener.
 * Survives COOP clearing `window.opener` after Toolio/Google redirects (postMessage cannot).
 */
export const TOOLIO_OAUTH_CHANNEL = 'pp_toolio_oauth_channel';

/** postMessage / BroadcastChannel payload type from the Toolio OAuth popup. */
export const TOOLIO_OAUTH_MESSAGE = 'pp_toolio_oauth' as const;

export type ToolioOauthMessage =
  | { type: typeof TOOLIO_OAUTH_MESSAGE; status: 'done' }
  | { type: typeof TOOLIO_OAUTH_MESSAGE; status: 'error'; error: string };

/** True when this browsing context is the Toolio sign-in popup (not the opener). */
export function isToolioOAuthPopupWindow(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.name === TOOLIO_OAUTH_WINDOW_NAME) return true;
  try {
    return new URLSearchParams(window.location.search).get('toolio_popup') === '1';
  } catch {
    return false;
  }
}

/** Notify the opener that Toolio OAuth finished (BroadcastChannel first, then window.opener). */
export function notifyToolioOAuthOpener(message: ToolioOauthMessage): void {
  try {
    const channel = new BroadcastChannel(TOOLIO_OAUTH_CHANNEL);
    channel.postMessage(message);
    channel.close();
  } catch {
    // BroadcastChannel unavailable; fall through to window.opener.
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
