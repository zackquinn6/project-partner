import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RateLimitRequest {
  email: string;
  action: 'check' | 'record_failure';
  ip_address?: string;
  user_agent?: string;
}

const handler = async (req: Request): Promise<Response> => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const body: RateLimitRequest = await req.json();
    const action = body?.action;
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (
      !email ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (action !== 'check' && action !== 'record_failure')
    ) {
      return new Response(
        JSON.stringify({ error: 'A valid email and action are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Request metadata is taken from the connection itself, never from the body,
    // so callers cannot forge the origin of a recorded failure.
    const ip_address =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('cf-connecting-ip') ||
      null;
    const user_agent = req.headers.get('user-agent')?.slice(0, 500) || null;

    if (action === 'check') {
      // Check if rate limit is exceeded
      const { data: isAllowed, error } = await supabase.rpc('check_rate_limit', {
        identifier: email,
        max_attempts: 5,
        window_minutes: 15
      });

      if (error) {
        console.error('Rate limit check error:', error);
        // Fail closed: if the rate-limit backend is unavailable, deny rather than
        // silently disabling brute-force protection.
        return new Response(
          JSON.stringify({ allowed: false, error: 'Rate limit unavailable' }),
          { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ allowed: isAllowed }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'record_failure') {
      // Only record a failure after verifying, server-side, that this password
      // really is rejected. This stops anyone locking out an arbitrary email
      // without making a genuine sign-in attempt.
      const password = typeof (body as any)?.password === 'string' ? (body as any).password : '';
      if (!password || password.length > 1024) {
        return new Response(
          JSON.stringify({ error: 'Password is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const verifier = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_ANON_KEY') ?? '',
        { auth: { persistSession: false, autoRefreshToken: false } }
      );
      const { data: verifyData, error: verifyError } = await verifier.auth.signInWithPassword({ email, password });
      if (!verifyError) {
        if (verifyData?.session) await verifier.auth.signOut().catch(() => {});
        return new Response(
          JSON.stringify({ success: true, recorded: false }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const msg = (verifyError.message || '').toLowerCase();
      if (!msg.includes('invalid login credentials')) {
        return new Response(
          JSON.stringify({ success: true, recorded: false }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      // Record failed login attempt
      const { error } = await supabase.rpc('log_failed_login', {
        user_email: email,
        ip_addr: ip_address || null,
        user_agent_string: user_agent || null
      });

      if (error) {
        console.error('Failed to log login attempt:', error);
        // Gracefully degrade - if logging fails, don't block the user
        // The client-side will handle rate limiting as fallback
        console.log('Failed to log attempt server-side, continuing anyway');
        return new Response(
          JSON.stringify({ success: true, fallback: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Invalid action' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Auth rate limit error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

serve(handler);