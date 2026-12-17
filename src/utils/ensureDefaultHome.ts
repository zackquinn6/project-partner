import { supabase } from '@/integrations/supabase/client';

const ensurePromises = new Map<string, Promise<void>>();

/**
 * Ensures the signed-in user has at least one home (primary "My Home" + home_details row).
 * Safe to call on every session; deduped per user while in flight.
 */
export async function ensureDefaultHomeForUser(userId: string): Promise<void> {
  const existing = ensurePromises.get(userId);
  if (existing) return existing;

  const p = (async () => {
    // Existence check via a row read - avoid HEAD/count-only requests that can omit count.
    const { data: existingHomes, error: existingError } = await supabase
      .from('homes')
      .select('id')
      .eq('user_id', userId)
      .limit(1);

    if (existingError) throw existingError;
    if ((existingHomes?.length ?? 0) > 0) return;

    const { data: newHome, error: insertError } = await supabase
      .from('homes')
      .insert({ user_id: userId, name: 'My Home', is_primary: true })
      .select('id')
      .single();

    if (insertError) throw insertError;

    const { error: detailsError } = await supabase
      .from('home_details')
      .insert({ home_id: newHome.id, home_ownership: 'own' });

    if (detailsError) throw detailsError;
  })().finally(() => {
    ensurePromises.delete(userId);
  });

  ensurePromises.set(userId, p);
  return p;
}

/**
 * After {@link ensureDefaultHomeForUser}, returns the primary home id when marked,
 * else the oldest home for the user.
 *
 * Do not resolve default home via `ORDER BY is_primary DESC` alone - Postgres DESC
 * sorts NULLS FIRST, so a null `is_primary` row can beat the real primary.
 */
export async function getDefaultHomeIdForUser(userId: string): Promise<string> {
  await ensureDefaultHomeForUser(userId);

  const { data: primary, error: primaryError } = await supabase
    .from('homes')
    .select('id')
    .eq('user_id', userId)
    .eq('is_primary', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (primaryError) throw primaryError;
  if (primary?.id) return primary.id;

  const { data: fallback, error: fallbackError } = await supabase
    .from('homes')
    .select('id')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (fallbackError) throw fallbackError;
  if (!fallback?.id) throw new Error('Expected a home row after ensureDefaultHomeForUser');
  return fallback.id;
}
