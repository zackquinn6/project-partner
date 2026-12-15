import React, { createContext, useContext, ReactNode } from 'react';
import {
  useWorkshopDashboardStats,
  type WorkshopDashboardStats,
} from '@/hooks/useWorkshopDashboardStats';

const WorkshopDashboardStatsContext = createContext<WorkshopDashboardStats | undefined>(
  undefined
);

/**
 * Prefetches My Workshop glance data at the app shell so home_tasks / homes /
 * maintenance start with auth alongside project_runs, not after Home mounts.
 */
export const WorkshopDashboardStatsProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const stats = useWorkshopDashboardStats();
  return (
    <WorkshopDashboardStatsContext.Provider value={stats}>
      {children}
    </WorkshopDashboardStatsContext.Provider>
  );
};

export function useWorkshopDashboardStatsContext(): WorkshopDashboardStats {
  const context = useContext(WorkshopDashboardStatsContext);
  if (context === undefined) {
    throw new Error(
      'useWorkshopDashboardStatsContext must be used within a WorkshopDashboardStatsProvider'
    );
  }
  return context;
}
