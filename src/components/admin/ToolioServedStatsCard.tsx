import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';

type ServedStats = {
  executions: number;
  served_by_toolio: number;
};

function currentMonthRange(): { from: string; to: string; label: string } {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const label = from.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { from: from.toISOString(), to: to.toISOString(), label };
}

/**
 * Admin KPI: project executions created this month vs distinct runs with a Toolio rental order.
 */
export function ToolioServedStatsCard() {
  const [stats, setStats] = useState<ServedStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [monthLabel, setMonthLabel] = useState('');

  useEffect(() => {
    const range = currentMonthRange();
    setMonthLabel(range.label);
    let cancelled = false;
    void (async () => {
      const { data, error: rpcError } = await supabase.rpc('toolio_served_run_stats' as never, {
        p_from: range.from,
        p_to: range.to,
      } as never);
      if (cancelled) return;
      if (rpcError) {
        setError(rpcError.message);
        return;
      }
      const payload = data as ServedStats | null;
      if (
        !payload ||
        typeof payload.executions !== 'number' ||
        typeof payload.served_by_toolio !== 'number'
      ) {
        setError('Unexpected stats response');
        return;
      }
      setStats(payload);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Toolio-served executions</CardTitle>
        <p className="text-sm text-muted-foreground">{monthLabel || 'This month'}</p>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-destructive">{error}</p>
        ) : stats == null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-2xl font-semibold tabular-nums">{stats.executions}</p>
              <p className="text-xs text-muted-foreground">Executions started</p>
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums">{stats.served_by_toolio}</p>
              <p className="text-xs text-muted-foreground">Served by Toolio</p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
