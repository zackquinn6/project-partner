/** `window.open` name for the Toolio OAuth popup - survives cross-origin redirects. */
export const TOOLIO_OAUTH_WINDOW_NAME = 'toolio-oauth';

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
