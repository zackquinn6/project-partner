import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { TOOLIO_OAUTH_WINDOW_NAME } from '@/utils/toolioOAuthPopup';

/** postMessage type from the Toolio OAuth popup back to the opener. */
export const TOOLIO_OAUTH_MESSAGE = 'pp_toolio_oauth' as const;

type ToolioOauthMessage =
  | { type: typeof TOOLIO_OAUTH_MESSAGE; status: 'done' }
  | { type: typeof TOOLIO_OAUTH_MESSAGE; status: 'error'; error: string };

function notifyOpener(message: ToolioOauthMessage) {
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(message, window.location.origin);
      window.opener.focus();
    }
  } catch {
    // Opener may be cross-origin-isolated after the OAuth hop; session still syncs via storage.
  }
}

function tryClosePopup() {
  try {
    window.close();
  } catch {
    // Browsers may block close after cross-origin redirects.
  }
}

/**
 * Runs inside the Toolio OAuth popup after Supabase redirects back to Project Partner.
 * Exchanges the code (detectSessionInUrl), tells the opener, then closes.
 * Never navigates this window into the main app.
 */
export function ToolioPopupCallback() {
  const [error, setError] = useState<string | null>(null);
  const [needsManualClose, setNeedsManualClose] = useState(false);
  const finished = useRef(false);

  useEffect(() => {
    // Keep the popup identity even if the redirect dropped ?toolio_popup=1.
    if (window.name !== TOOLIO_OAUTH_WINDOW_NAME) {
      window.name = TOOLIO_OAUTH_WINDOW_NAME;
    }

    const finish = (message: ToolioOauthMessage) => {
      if (finished.current) return;
      finished.current = true;
      notifyOpener(message);
      tryClosePopup();
      // If the browser refused close, stay on this page - do not load the main app.
      window.setTimeout(() => {
        if (!window.closed) setNeedsManualClose(true);
      }, 250);
    };

    const returned = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);
    const oauthError = returned.get('error_description') ?? returned.get('error');
    if (oauthError) {
      setError(oauthError);
      finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'error', error: oauthError });
      return;
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
        finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'done' });
      }
    });

    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'done' });
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      {error ? (
        <>
          <p className="text-sm text-destructive">{error}</p>
          {needsManualClose ? (
            <Button type="button" variant="outline" onClick={() => tryClosePopup()}>
              Close window
            </Button>
          ) : null}
        </>
      ) : needsManualClose ? (
        <>
          <p className="text-sm text-foreground">Signed in. Return to the original Project Partner window.</p>
          <Button type="button" onClick={() => tryClosePopup()}>
            Close this window
          </Button>
        </>
      ) : (
        <>
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">Completing Toolio sign-in</p>
        </>
      )}
    </div>
  );
}
