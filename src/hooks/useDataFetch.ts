import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { reportUserFacingError } from '@/utils/errorReporting';

interface UseDataFetchOptions<T> {
  table: string;
  select?: string;
  filters?: Array<{ column: string; value: any; operator?: string }>;
  orderBy?: { column: string; ascending?: boolean };
  transform?: (data: any[]) => T[];
  dependencies?: any[];
  cacheKey?: string;
  enabled?: boolean; // Add enabled parameter to interface
}

interface UseDataFetchResult<T> {
  data: T[];
  loading: boolean;
  error: Error | null;
  refetch: () => Promise<void>;
  mutate: (newData: T[]) => void;
}

const dataCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

function readFreshCache<T>(cacheKey?: string): { data: T[]; hit: boolean } {
  if (!cacheKey) return { data: [], hit: false };
  const cached = dataCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
    return { data: cached.data as T[], hit: true };
  }
  return { data: [], hit: false };
}

export function useDataFetch<T = any>({
  table,
  select = '*',
  filters = [],
  orderBy,
  transform,
  dependencies = [],
  cacheKey,
  enabled = true // Add enabled parameter
}: UseDataFetchOptions<T>): UseDataFetchResult<T> {
  const { user } = useAuth();
  // Hydrate from module cache on first paint so remounts do not flash empty rows.
  const [data, setData] = useState<T[]>(() => {
    if (!enabled) return [];
    return readFreshCache<T>(cacheKey).data;
  });
  const [loading, setLoading] = useState(() => {
    if (!enabled) return false;
    return !readFreshCache(cacheKey).hit;
  });
  const [error, setError] = useState<Error | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastFetchParams = useRef<string>('');
  /** Latest data for refetch/silent logic without stale closures */
  const dataRef = useRef<T[]>([]);

  // Memoize fetch parameters to avoid unnecessary re-fetches
  const fetchParams = useMemo(() => {
    return JSON.stringify({
      table,
      select,
      filters,
      orderBy,
      cacheKey,
      enabled
    });
  }, [table, select, filters, orderBy, cacheKey, enabled]);

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  const fetchData = useCallback(
    async (useCache = true, options?: { silent?: boolean }) => {
    // Skip fetch if disabled
    if (!enabled) {
      return;
    }

    const silentRefresh = options?.silent === true;
    const hasRows = dataRef.current.length > 0;

    // Prevent duplicate fetches with same parameters (only for cached reads; refetch passes useCache=false and must hit the network)
    if (useCache && fetchParams === lastFetchParams.current && hasRows) {
      return;
    }

    if (cacheKey && useCache) {
      const cached = dataCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        setData(cached.data);
        setLoading(false);
        return;
      }
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();
    // Background refetch: keep showing existing data - avoids app-wide "reset" when Project Management dispatches refetch-projects.
    if (!silentRefresh || !hasRows) {
      setLoading(true);
    }
    setError(null);

    try {
      let query = supabase.from(table as any).select(select);

      // Apply filters
      filters.forEach(filter => {
        const { column, value, operator = 'eq' } = filter;
        query = (query as any)[operator](column, value);
      });
      
      // Apply ordering
      if (orderBy) {
        query = query.order(orderBy.column, { ascending: orderBy.ascending ?? false });
      }

      const { data: result, error: fetchError } = await query;

      if (fetchError) {
        throw new Error(fetchError.message);
      }

      const transformedData = transform ? transform(result || []) : (result || []) as T[];
      
      setData(transformedData);
      lastFetchParams.current = fetchParams;
      
      if (cacheKey) {
        dataCache.set(cacheKey, { data: transformedData, timestamp: Date.now() });
      }

    } catch (err) {
      if (err instanceof Error && err.name !== 'AbortError') {
        setError(err);

        const isNetworkFailure =
          err.message === 'Failed to fetch' || err.message.includes('Failed to fetch');

        // Skip toast for transient preview/network failures (Tracking Prevention / CORS / 504).
        if (!err.message.includes('No rows') && !isNetworkFailure) {
          await reportUserFacingError({
            source: 'data_fetch',
            operation: `load_${table}`,
            userId: user?.id,
            error: err,
            userMessage: 'Some of this page could not be loaded, so what you see may be incomplete.',
            notificationTitle: 'Page data did not load',
            toastPresenter: 'ui-toast',
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, [table, select, JSON.stringify(filters), JSON.stringify(orderBy), cacheKey, transform, enabled, fetchParams, user?.id]);

  const refetch = useCallback(() => fetchData(false, { silent: true }), [fetchData]);

  const mutate = useCallback((newData: T[]) => {
    setData(newData);
    if (cacheKey) {
      dataCache.set(cacheKey, { data: newData, timestamp: Date.now() });
    }
  }, [cacheKey]);

  useEffect(() => {
    if (enabled) {
      fetchData();
    }
    
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [enabled, table, select, JSON.stringify(filters), JSON.stringify(orderBy), cacheKey, ...dependencies]);

  return { data, loading, error, refetch, mutate };
}