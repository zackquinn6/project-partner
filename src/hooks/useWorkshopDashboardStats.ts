import { useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useProjectData } from '@/contexts/ProjectDataContext';
import { useDataFetch } from '@/hooks/useDataFetch';
import { countDueSoon } from '@/utils/maintenanceProgress';
import { calculateProjectProgress } from '@/utils/progressCalculation';
import { countProjectRunsInProgressOnDashboard } from '@/utils/projectDashboardStatus';

export interface WorkshopDashboardStats {
  activeProjects: number;
  completedProjects: number;
  openTasks: number;
  maintenanceDueSoon: number;
  /** True until project runs and task/maintenance sources have resolved. */
  loading: boolean;
}

/**
 * My Workshop glance metrics. Project counts derive from ProjectDataContext (already
 * fetched at app root). Home tasks, homes, and maintenance load in parallel via
 * useDataFetch so they start with auth rather than after the dashboard mounts.
 */
export function useWorkshopDashboardStats(): WorkshopDashboardStats {
  const { user } = useAuth();
  const { projectRuns, projectRunsLoading } = useProjectData();
  const enabled = !!user?.id;
  const userId = user?.id;

  const activeProjects = useMemo(
    () => countProjectRunsInProgressOnDashboard(projectRuns),
    [projectRuns]
  );

  const completedProjects = useMemo(() => {
    if (!projectRuns?.length) return 0;
    return projectRuns.filter((run) => {
      if (run.status === 'cancelled' || run.status === 'not-a-fit') return false;
      try {
        return calculateProjectProgress(run) >= 100;
      } catch {
        return (run.progress || 0) >= 100;
      }
    }).length;
  }, [projectRuns]);

  const {
    data: homeTasks,
    loading: homeTasksLoading,
  } = useDataFetch<{ id: string; status: string | null; project_run_id: string | null }>({
    table: 'home_tasks',
    select: 'id, status, project_run_id',
    filters: enabled && userId ? [{ column: 'user_id', value: userId }] : [],
    cacheKey: enabled && userId ? `workshop_home_tasks_${userId}` : undefined,
    enabled,
    dependencies: [userId],
  });

  const {
    data: homes,
    loading: homesLoading,
  } = useDataFetch<{ id: string }>({
    table: 'homes',
    select: 'id',
    filters: enabled && userId ? [{ column: 'user_id', value: userId }] : [],
    orderBy: { column: 'is_primary', ascending: false },
    cacheKey: enabled && userId ? `workshop_homes_${userId}` : undefined,
    enabled,
    dependencies: [userId],
  });

  // All active maintenance for the user (parallel with homes); scoped to primary home below.
  const {
    data: maintenanceTasks,
    loading: maintenanceLoading,
  } = useDataFetch<{
    id: string;
    home_id: string;
    last_completed: string | null;
    next_due: string | null;
    frequency_days: number | null;
    progress_percentage: number | null;
  }>({
    table: 'user_maintenance_tasks',
    select: 'id, home_id, last_completed, next_due, frequency_days, progress_percentage',
    filters:
      enabled && userId
        ? [
            { column: 'user_id', value: userId },
            { column: 'is_active', value: true },
          ]
        : [],
    cacheKey: enabled && userId ? `workshop_maint_${userId}` : undefined,
    enabled,
    dependencies: [userId],
  });

  const firstHomeId = homes[0]?.id;

  const openTasks = useMemo(
    () => homeTasks.filter((t) => t.status !== 'closed').length,
    [homeTasks]
  );

  const maintenanceDueSoon = useMemo(() => {
    if (!firstHomeId) return 0;
    const forHome = maintenanceTasks.filter((t) => t.home_id === firstHomeId);
    return countDueSoon(forHome);
  }, [maintenanceTasks, firstHomeId]);

  const loading =
    enabled &&
    (projectRunsLoading || homeTasksLoading || homesLoading || maintenanceLoading);

  return {
    activeProjects,
    completedProjects,
    openTasks,
    maintenanceDueSoon,
    loading,
  };
}
