import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { User, Session, type Provider } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { sanitizeInput } from '@/utils/inputSanitization';
import { logAuthenticationEvent, logSecurityViolation } from '@/utils/enhancedSecurityLogger';
import { cleanupSessionData } from '@/utils/sessionSecurity';
import { useGuest } from './GuestContext';
import { ensureDefaultHomeForUser } from '@/utils/ensureDefaultHome';
import {
  TOOLIO_OAUTH_CHANNEL,
  TOOLIO_OAUTH_MESSAGE,
  TOOLIO_OAUTH_RESULT_KEY,
  TOOLIO_OAUTH_WINDOW_NAME,
  consumeToolioOAuthStoredResult,
  type ToolioOauthMessage,
} from '@/utils/toolioOAuthPopup';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signingOut: boolean;
  signUp: (email: string, password: string, guestData?: any) => Promise<{ error: any }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signInWithGoogle: () => Promise<{ error: any }>;
  signInWithToolio: (redirectTo: string) => Promise<{ error: { message: string } | null }>;
  signOut: () => Promise<void>;
  continueAsGuest: () => void;
}

// Reuse one context instance across hot reloads so consumers and the mounted
// provider never see different context identities.
const AuthContextStore = globalThis as typeof globalThis & {
  __projectPartnerAuthContext?: React.Context<AuthContextType | undefined>;
};
const AuthContext =
  AuthContextStore.__projectPartnerAuthContext ?? createContext<AuthContextType | undefined>(undefined);
AuthContextStore.__projectPartnerAuthContext = AuthContext;

/**
 * Supabase custom OIDC provider backed by Toolio's OAuth server. supabase-js 2.55's `Provider`
 * union predates `custom:` identifiers; the client passes the string through to /authorize unchanged.
 */
const TOOLIO_PROVIDER = 'custom:toolio' as Provider;
/** Set before the Toolio redirect so the return trip can be logged as a success or failure. */
const TOOLIO_SIGN_IN_PENDING_KEY = 'pp_toolio_sign_in_pending';

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const { setGuestMode, transferGuestDataToUser, guestData } = useGuest();
  const guestRunsRef = useRef(guestData.projectRuns);
  guestRunsRef.current = guestData.projectRuns;

  /** What the email sign-in and sign-up paths do, for a Toolio sign-in that just returned. */
  const completeToolioSignIn = async (signedIn: User) => {
    await logAuthenticationEvent(signedIn.email ?? signedIn.id, true, 'toolio_oauth', {
      linked_providers: signedIn.app_metadata?.providers ?? [],
    });
    const { error: sessionErr } = await supabase.from('user_sessions').insert({
      user_id: signedIn.id,
      user_agent: navigator.userAgent
    });
    if (sessionErr && sessionErr.code !== 'PGRST204' && sessionErr.code !== '42P01') {
      console.error('Failed to create session log:', sessionErr);
    }
    // Guest preview never writes a plan. Drop any leftover local guest cache on sign-in.
    if (guestRunsRef.current.length > 0) {
      try {
        await transferGuestDataToUser(signedIn.id);
      } catch (transferError) {
        console.error('Failed to clear guest preview cache:', transferError);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;

    const applySession = (nextSession: Session | null) => {
      if (cancelled) return;
      setSession(nextSession);
      // The session is re-sent whenever the tab regains focus. Keep the same user object
      // when nothing about the account changed, so open forms do not reload.
      setUser((prev) => {
        const next = nextSession?.user ?? null;
        return prev && next && prev.id === next.id && prev.updated_at === next.updated_at
          ? prev
          : next;
      });
      if (nextSession?.user) {
        setGuestMode(false);
      }
      setLoading(false);
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        applySession(nextSession);
        if (
          (event === 'SIGNED_IN' || event === 'USER_UPDATED') &&
          nextSession &&
          sessionStorage.getItem(TOOLIO_SIGN_IN_PENDING_KEY)
        ) {
          sessionStorage.removeItem(TOOLIO_SIGN_IN_PENDING_KEY);
          // Supabase holds an auth lock during this callback; awaited queries must run after it.
          setTimeout(() => void completeToolioSignIn(nextSession.user), 0);
        }
      }
    );

    if (sessionStorage.getItem(TOOLIO_SIGN_IN_PENDING_KEY)) {
      const returned = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`);
      const oauthError = returned.get('error_description') ?? returned.get('error');
      if (oauthError) {
        sessionStorage.removeItem(TOOLIO_SIGN_IN_PENDING_KEY);
        void logAuthenticationEvent('toolio_oauth', false, 'toolio_oauth', { error: oauthError });
      }
    }

    // Preview iframes / tracking prevention can fail token refresh with "Failed to fetch".
    // Never leave the app stuck waiting on auth initialization.
    const initTimeout = window.setTimeout(() => {
      if (!cancelled) setLoading(false);
    }, 5000);

    void supabase.auth
      .getSession()
      .then(({ data: { session: nextSession } }) => {
        window.clearTimeout(initTimeout);
        applySession(nextSession);
      })
      .catch((err) => {
        // Rejected getSession (e.g. token refresh network error) must clear loading;
        // otherwise /auth stays on the spinner forever.
        window.clearTimeout(initTimeout);
        console.error('Auth getSession failed:', err);
        const message = err instanceof Error ? err.message : String(err);
        const networkFailure =
          message.includes('Failed to fetch') || message.includes('NetworkError');
        if (networkFailure) {
          setLoading(false);
          return;
        }
        applySession(null);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(initTimeout);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user?.id || loading) return;
    void ensureDefaultHomeForUser(user.id).catch((err) => {
      console.error('ensureDefaultHomeForUser failed:', err);
    });
  }, [user?.id, loading]);

  const signUp = async (email: string, password: string, guestData?: any) => {
    // Sanitize inputs
    const sanitizedEmail = sanitizeInput(email.trim().toLowerCase());
    
    const explicitRedirect = import.meta.env.VITE_AUTH_EMAIL_REDIRECT_URL;
    const redirectUrl =
      typeof explicitRedirect === 'string' && explicitRedirect.trim() !== ''
        ? explicitRedirect.trim()
        : `${window.location.origin}/auth`;

    const { error } = await supabase.auth.signUp({
      email: sanitizedEmail,
      password,
      options: {
        emailRedirectTo: redirectUrl,
      },
    });

    // Log sign-up attempt
    await logAuthenticationEvent(sanitizedEmail, !error, 'email_signup', {
      redirectUrl,
      timestamp: Date.now()
    });

    if (error) {
      await logSecurityViolation(
        'signup_failed',
        `Sign-up failed for ${sanitizedEmail}: ${error.message}`,
        'medium',
        { email: sanitizedEmail, errorCode: error.message }
      );
    } else if (guestData) {
      try {
        const signedUp = (await supabase.auth.getUser()).data.user;
        if (signedUp) {
          await transferGuestDataToUser(signedUp.id);
        }
      } catch (transferError) {
        console.error('Failed to clear guest preview cache:', transferError);
      }
    }

    return { error };
  };

  const signIn = async (email: string, password: string) => {
    // Sanitize inputs
    const sanitizedEmail = sanitizeInput(email.trim().toLowerCase());
    const LOGIN_TIMEOUT_MS = 8000;
    const LOGIN_TIMEOUT_MESSAGE = 'Login failed. Try again later.';

    const runSignIn = async (): Promise<{ error: any }> => {
      // Primary path: server rate-limit gate. Deny on explicit allowed=false or transport failure.
      const { data: rateLimitResult, error: rateLimitError } = await supabase.functions.invoke('auth-rate-limit', {
        body: {
          email: sanitizedEmail,
          action: 'check',
        },
      });

      if (rateLimitError || rateLimitResult?.allowed === false) {
        await logSecurityViolation(
          'rate_limit_exceeded',
          `Authentication rate limit exceeded for ${sanitizedEmail}`,
          'medium',
          { email: sanitizedEmail }
        );
        return { error: { message: 'Too many login attempts. Please try again later.' } };
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: sanitizedEmail,
        password,
      });

      // Log authentication attempt
      await logAuthenticationEvent(sanitizedEmail, !error, 'email', {
        timestamp: Date.now()
      });
      
      // Log failed login attempts on server
      if (error) {
        await supabase.functions.invoke('auth-rate-limit', {
          body: {
            email: sanitizedEmail,
            action: 'record_failure',
            password,
          }
        });

        await logSecurityViolation(
          'authentication_failed',
          `Failed login attempt for ${sanitizedEmail}: ${error.message}`,
          'medium',
          { email: sanitizedEmail, errorCode: error.message }
        );
      }
      
      return { error };
    };

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        runSignIn(),
        new Promise<{ error: { message: string } }>((resolve) => {
          timeoutId = setTimeout(() => {
            resolve({ error: { message: LOGIN_TIMEOUT_MESSAGE } });
          }, LOGIN_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  };

  const signInWithGoogle = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/`
        }
      });

      // Log OAuth attempt
      await logAuthenticationEvent('google_oauth', !error, 'google', {
        redirectTo: `${window.location.origin}/`,
        timestamp: Date.now()
      });
      
      if (error) {
        await logSecurityViolation(
          'oauth_failed',
          `Google OAuth authentication failed: ${error.message}`,
          'medium',
          { provider: 'google', errorCode: error.message }
        );

        // Show user-friendly error message and recommend direct signup
        const userFriendlyError = { 
          message: 'Google sign-up is currently experiencing issues. Please try signing up directly with your email and password instead.' 
        };
        return { error: userFriendlyError };
      }
      
      return { error };
    } catch (err) {
      await logSecurityViolation(
        'oauth_error',
        `Google OAuth unexpected error: ${err}`,
        'medium',
        { provider: 'google', error: String(err) }
      );

      // Fallback error for any unexpected issues
      return { 
        error: { 
          message: 'Google sign-up is currently experiencing issues. Please try signing up directly with your email and password instead.' 
        } 
      };
    }
  };

  /**
   * Signs in through Toolio in a small popup (OAuth stays off the main window).
   * Return URL is always `${window.location.origin}/auth?toolio_popup=1` so local stays local.
   * Allowlist must include that exact URL for every origin in use, including
   * http://localhost:8081/auth?toolio_popup=1 and https://projectpartner.toolio.us/auth?toolio_popup=1.
   * Same-email accounts are linked, not duplicated.
   */
  const signInWithToolio = async (_redirectTo: string): Promise<{ error: { message: string } | null }> => {
    sessionStorage.setItem(TOOLIO_SIGN_IN_PENDING_KEY, String(Date.now()));
    const popupReturnTo = `${window.location.origin}/auth?toolio_popup=1`;
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: TOOLIO_PROVIDER,
      options: {
        redirectTo: popupReturnTo,
        skipBrowserRedirect: true,
      },
    });
    if (error || !data.url) {
      sessionStorage.removeItem(TOOLIO_SIGN_IN_PENDING_KEY);
      const message = error?.message ?? 'Toolio sign-in could not start.';
      await logAuthenticationEvent('toolio_oauth', false, 'toolio_oauth', { error: message });
      return { error: { message } };
    }

    // Sized for Toolio's Google-like /auth?oauth=1 card (~450px) with margin.
    // Clamped to the screen so tablets / short displays still open usable.
    const width = Math.min(480, Math.max(320, window.screen.availWidth - 48));
    const height = Math.min(720, Math.max(480, window.screen.availHeight - 72));
    const left = Math.round(window.screenX + Math.max(0, (window.outerWidth - width) / 2));
    const top = Math.round(window.screenY + Math.max(0, (window.outerHeight - height) / 2));
    // Named window without noopener so the popup can postMessage back via window.opener.
    // The name survives Toolio/Google redirects so the return tab always closes instead of
    // becoming a second Project Partner main window.
    const popup = window.open(
      data.url,
      TOOLIO_OAUTH_WINDOW_NAME,
      `popup=yes,width=${width},height=${height},left=${left},top=${top}`
    );
    if (!popup) {
      // Popup blocked: continue in this tab with the same authorize URL (PKCE verifier already stored).
      window.location.assign(data.url);
      return new Promise(() => {
        // Page is navigating away; never settle.
      });
    }

    return await new Promise<{ error: { message: string } | null }>((resolve) => {
      let settled = false;
      let absoluteTimer: ReturnType<typeof setTimeout> | undefined;
      let resultPoll = 0;
      let stopAuthListen: (() => void) | undefined;
      let channel: BroadcastChannel | undefined;

      const handlePopupPayload = (payload: ToolioOauthMessage | { type?: string; status?: string; error?: string } | null) => {
        if (!payload || payload.type !== TOOLIO_OAUTH_MESSAGE) return;
        if (payload.status === 'error') {
          sessionStorage.removeItem(TOOLIO_SIGN_IN_PENDING_KEY);
          void logAuthenticationEvent('toolio_oauth', false, 'toolio_oauth', { error: payload.error });
          settle({ error: { message: payload.error ?? 'Toolio sign-in failed.' } });
          return;
        }
        if (payload.status === 'done') {
          // Wait for the opener session so Auth redirect does not hang on a done signal alone.
          void supabase.auth.getSession().then(({ data: { session } }) => {
            if (session) {
              settle({ error: null });
              return;
            }
            window.setTimeout(() => {
              void supabase.auth.getSession().then(({ data: { session: delayed } }) => {
                if (delayed) {
                  settle({ error: null });
                  return;
                }
                sessionStorage.removeItem(TOOLIO_SIGN_IN_PENDING_KEY);
                settle({ error: { message: 'Toolio sign-in did not complete. Try again.' } });
              });
            }, 800);
          });
        }
      };

      const onWindowMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        handlePopupPayload(event.data as ToolioOauthMessage | null);
      };

      // storage events fire in *other* same-origin windows when the popup writes the result.
      const onStorage = (event: StorageEvent) => {
        if (event.key !== TOOLIO_OAUTH_RESULT_KEY || event.newValue == null) return;
        handlePopupPayload(consumeToolioOAuthStoredResult());
      };

      const settle = (result: { error: { message: string } | null }) => {
        if (settled) return;
        settled = true;
        window.clearInterval(resultPoll);
        if (absoluteTimer !== undefined) window.clearTimeout(absoluteTimer);
        window.removeEventListener('message', onWindowMessage);
        window.removeEventListener('storage', onStorage);
        try {
          channel?.close();
        } catch {
          // ignore
        }
        stopAuthListen?.();
        resolve(result);
      };

      // BroadcastChannel + localStorage survive COOP: provider pages make popup.closed===true
      // while the window is still open, so we must not treat closed as cancellation.
      try {
        channel = new BroadcastChannel(TOOLIO_OAUTH_CHANNEL);
        channel.onmessage = (event: MessageEvent) => {
          handlePopupPayload(event.data as ToolioOauthMessage | null);
        };
      } catch {
        channel = undefined;
      }

      // Shared localStorage session broadcast; popup messages are a backup.
      // USER_UPDATED covers Link accounts when Toolio attaches to an existing session.
      const {
        data: { subscription: authSub },
      } = supabase.auth.onAuthStateChange((event, nextSession) => {
        if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && nextSession) {
          settle({ error: null });
        }
      });
      stopAuthListen = () => authSub.unsubscribe();

      // Poll stored result in case the storage event was missed (same-tab edge cases).
      resultPoll = window.setInterval(() => {
        handlePopupPayload(consumeToolioOAuthStoredResult());
      }, 400);

      // Absolute bound only. Never cancel on popup.closed - COOP reports closed during Toolio/Google.
      const ABSOLUTE_TIMEOUT_MS = 5 * 60 * 1000;
      absoluteTimer = setTimeout(() => {
        if (sessionStorage.getItem(TOOLIO_SIGN_IN_PENDING_KEY)) {
          sessionStorage.removeItem(TOOLIO_SIGN_IN_PENDING_KEY);
          settle({ error: { message: 'Toolio sign-in timed out. Try again.' } });
          return;
        }
        settle({ error: null });
      }, ABSOLUTE_TIMEOUT_MS);

      window.addEventListener('message', onWindowMessage);
      window.addEventListener('storage', onStorage);
      handlePopupPayload(consumeToolioOAuthStoredResult());
    });
  };

  const signOut = async () => {
    if (signingOut) return; // Prevent multiple sign out attempts
    
    try {
      setSigningOut(true);
      // Clean up session data before signing out
      await cleanupSessionData(user?.id);
      await supabase.auth.signOut();
    } catch (error: any) {
      // Gracefully handle session_not_found errors (we're already signed out)
      if (!(error?.message?.includes('session_not_found') || error?.code === 'session_not_found')) {
        console.error('Sign out error:', error);
        throw error;
      }
    } finally {
      setSigningOut(false);
    }
  };

  const continueAsGuest = () => {
    setGuestMode(true);
    setLoading(false);
  };

  const value = {
    user,
    session,
    loading,
    signingOut,
    signUp,
    signIn,
    signInWithGoogle,
    signInWithToolio,
    signOut,
    continueAsGuest,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};