import React, { createContext, useContext, ReactNode } from 'react';
import { Project } from '@/interfaces/Project';
import { ProjectRun } from '@/interfaces/ProjectRun';
import { useProjectData } from './ProjectDataContext';
import { useProjectActions, type ProjectRunUpdate } from './ProjectActionsContext';
import { useUserRole } from '@/hooks/useUserRole';

// Legacy context for backwards compatibility
interface ProjectContextType {
  projects: Project[];
  projectRuns: ProjectRun[];
  currentProject: Project | null;
  currentProjectRun: ProjectRun | null;
  isAdmin: boolean;
  loading: boolean;
  setCurrentProject: (project: Project | null) => void;
  setCurrentProjectRun: (projectRun: ProjectRun | null) => void;
  addProject: (project: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string | null>;
  createProjectRun: (
    project: Project,
    customName?: string,
    homeId?: string,
    options?: { riskFocusSession?: boolean }
  ) => Promise<string | null>;
  addProjectRun: (projectRun: Omit<ProjectRun, 'id' | 'createdAt' | 'updatedAt'>, onSuccess?: (projectRunId: string) => void) => Promise<void>;
  updateProject: (project: Project) => Promise<void>;
  updateProjectRun: (update: ProjectRunUpdate) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  deleteProjectRun: (projectRunId: string) => Promise<void>;
  fetchProjects: () => Promise<void>;
  fetchProjectRuns: () => Promise<void>;
  refreshProjectRunFromTemplate: (runId: string) => Promise<void>;
}

// Reuse one context instance across hot reloads so consumers and the mounted
// provider never see different context identities.
const projectContextStore = globalThis as typeof globalThis & {
  __projectPartnerProjectContext?: React.Context<ProjectContextType | undefined>;
};

const ProjectContext =
  projectContextStore.__projectPartnerProjectContext ??
  createContext<ProjectContextType | undefined>(undefined);

projectContextStore.__projectPartnerProjectContext = ProjectContext;

export const useProject = () => {
  const context = useContext(ProjectContext);
  if (context === undefined) {
    throw new Error('useProject must be used within a ProjectProvider');
  }
  return context;
};

interface ProjectProviderProps {
  children: ReactNode;
}

// Lightweight wrapper that combines the new split contexts for backwards compatibility
export const ProjectProvider: React.FC<ProjectProviderProps> = ({ children }) => {
  const projectData = useProjectData();
  const projectActions = useProjectActions();
  const { isAdmin } = useUserRole();

  const {
    projects,
    projectRuns,
    loading,
    refetchProjects,
    refetchProjectRuns
  } = projectData;

  const {
    currentProject,
    currentProjectRun,
    setCurrentProject,
    setCurrentProjectRun,
    addProject,
    createProjectRun,
    addProjectRun,
    updateProject,
    updateProjectRun,
    deleteProject,
    deleteProjectRun,
    refreshProjectRunFromTemplate
  } = projectActions;

  const value = {
    projects,
    projectRuns,
    currentProject,
    currentProjectRun,
    isAdmin,
    loading,
    setCurrentProject,
    setCurrentProjectRun,
    addProject,
    createProjectRun,
    addProjectRun,
    updateProject,
    updateProjectRun,
    deleteProject,
    deleteProjectRun,
    fetchProjects: refetchProjects,
    fetchProjectRuns: refetchProjectRuns,
    refreshProjectRunFromTemplate
  };

  return (
    <ProjectContext.Provider value={value}>
      {children}
    </ProjectContext.Provider>
  );
};