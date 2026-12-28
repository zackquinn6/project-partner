import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import {
  TOOLIO_OAUTH_MESSAGE,
  TOOLIO_OAUTH_WINDOW_NAME,
  notifyToolioOAuthOpener,
  type ToolioOauthMessage,
} from '@/utils/toolioOAuthPopup';

export { TOOLIO_OAUTH_MESSAGE };

function tryClosePopup() {
  try {
    window.close();
  } catch {
    // Browsers may block close after cross-origin redirects.
  }
}

function hasLiveOpener(): boolean {
  try {
    return Boolean(window.opener && !window.opener.closed);
  } catch {
    return false;
  }
}

/**
 * Runs inside the Toolio OAuth popup after Supabase redirects back to Project Partner.
 * Exchanges the PKCE code, tells the opener, then closes.
 * If this was a full-page fallback (no popup), enters the main app instead of closing.
 */
export function ToolioPopupCallback() {
  const [error, setError] = useState<string | null>(null);
  const [needsManualClose, setNeedsManualClose] = useState(false);
  const finished = useRef(false);
  // Capture before we rewrite window.name - distinguishes window.open popup from full-page return.
  const openedAsNamedPopup = useRef(window.name === TOOLIO_OAUTH_WINDOW_NAME);

  useEffect(() => {
    if (window.name !== TOOLIO_OAUTH_WINDOW_NAME) {
      window.name = TOOLIO_OAUTH_WINDOW_NAME;
    }

    const enterAppInThisWindow = () => {
      window.name = '';
      window.location.replace('/');
    };

    const finish = (message: ToolioOauthMessage) => {
      if (finished.current) return;
      finished.current = true;
      notifyToolioOAuthOpener(message);

      // Full-page OAuth (popup blocked): no opener to hand off to - continue here.
      if (!openedAsNamedPopup.current && !hasLiveOpener()) {
        if (message.status === 'error') {
          setError(message.error);
          return;
        }
        enterAppInThisWindow();
        return;
      }

      // Brief delay so storage / BroadcastChannel can reach the opener before this context tears down.
      window.setTimeout(() => {
        tryClosePopup();
        window.setTimeout(() => {
          if (!window.closed) {
            // COOP may have nullified opener; session is still on this origin - use this window.
            if (message.status === 'done' && !hasLiveOpener()) {
              enterAppInThisWindow();
              return;
            }
            setNeedsManualClose(true);
          }
        }, 250);
      }, 75);
    };

    let cancelled = false;

    const run = async () => {
      const returned = new URLSearchParams(
        `${window.location.search.slice(1)}&${window.location.hash.slice(1)}`
      );
      const oauthError = returned.get('error_description') ?? returned.get('error');
      if (oauthError) {
        if (!cancelled) {
          setError(oauthError);
          finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'error', error: oauthError });
        }
        return;
      }

      const code = returned.get('code');
      if (code) {
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        const clean = new URL(window.location.href);
        clean.searchParams.delete('code');
        clean.searchParams.delete('state');
        window.history.replaceState({}, '', `${clean.pathname}${clean.search}${clean.hash}`);
        if (cancelled) return;
        if (exchangeError) {
          // detectSessionInUrl may have already exchanged; fall through to getSession.
          console.error('Toolio OAuth code exchange:', exchangeError.message);
        } else if (data.session) {
          finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'done' });
          return;
        }
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      if (session) {
        finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'done' });
        return;
      }

      // Wait briefly for detectSessionInUrl / auth broadcast if exchange raced initialization.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
      if (cancelled) return;
      const { data: { session: delayed } } = await supabase.auth.getSession();
      if (delayed) {
        finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'done' });
        return;
      }

      const message = 'Toolio sign-in did not complete. Try again.';
      setError(message);
      finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'error', error: message });
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session) {
        finish({ type: TOOLIO_OAUTH_MESSAGE, status: 'done' });
      }
    });

    void run();

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      {error ? (
        <>
          <p className="text-sm text-destructive">{error}</p>
          {needsManualClose || !openedAsNamedPopup.current ? (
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
