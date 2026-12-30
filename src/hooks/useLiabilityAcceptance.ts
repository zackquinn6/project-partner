import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export function useLiabilityAcceptance() {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const [result, setResult] = useState<{
    userId: string;
    accepted: boolean;
    error: string | null;
  } | null>(null);

  const check = useCallback(async () => {
    setResult(null);
    if (!userId) return;
    const { data, error } = await supabase
      .from('usage_agreements')
      .select('id')
      .eq('user_id', userId)
      .eq('agreement_type', 'liability')
      .limit(1);
    setResult({
      userId,
      accepted: !error && data.length > 0,
      error: error ? error.message : null,
    });
  }, [userId]);

  useEffect(() => {
    void check();
  }, [check]);

  const current = result && result.userId === userId ? result : null;

  return {
    accepted: current?.accepted === true,
    error: current?.error ?? null,
    loading: authLoading || (Boolean(userId) && current === null),
    refetch: check,
  };
}
