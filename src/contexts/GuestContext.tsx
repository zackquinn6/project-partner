import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Project } from '@/interfaces/Project';
import { ProjectRun } from '@/interfaces/ProjectRun';

interface GuestData {
  projectRuns: ProjectRun[];
  preferences: Record<string, any>;
  temporaryId: string;
}

interface GuestContextType {
  isGuest: boolean;
  guestData: GuestData;
  setGuestMode: (enabled: boolean) => void;
  addGuestProjectRun: (projectRun: Omit<ProjectRun, 'id' | 'createdAt' | 'updatedAt'>) => void;
  updateGuestProjectRun: (projectRun: ProjectRun) => void;
  deleteGuestProjectRun: (projectRunId: string) => void;
  setGuestPreference: (key: string, value: any) => void;
  clearGuestData: () => void;
  transferGuestDataToUser: (userId: string) => Promise<GuestData>;
}

// Reuse one context instance across hot reloads so consumers and the mounted
// provider never see different context identities.
const GuestContextStore = globalThis as typeof globalThis & {
  __projectPartnerGuestContext?: React.Context<GuestContextType | undefined>;
};
const GuestContext =
  GuestContextStore.__projectPartnerGuestContext ?? createContext<GuestContextType | undefined>(undefined);
GuestContextStore.__projectPartnerGuestContext = GuestContext;

export const useGuest = () => {
  const context = useContext(GuestContext);
  if (context === undefined) {
    throw new Error('useGuest must be used within a GuestProvider');
  }
  return context;
};

interface GuestProviderProps {
  children: ReactNode;
}

const GUEST_MODE_KEY = 'pp_guest_preview';

export const GuestProvider: React.FC<GuestProviderProps> = ({ children }) => {
  const [isGuest, setIsGuest] = useState(() => {
    try {
      return sessionStorage.getItem(GUEST_MODE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [guestData, setGuestData] = useState<GuestData>(() => {
    // Try to load guest data from localStorage
    const saved = localStorage.getItem('guestData');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error('Failed to parse guest data:', e);
      }
    }
    return {
      projectRuns: [],
      preferences: {},
      temporaryId: `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    };
  });

  // Save guest data to localStorage whenever it changes
  useEffect(() => {
    if (isGuest) {
      localStorage.setItem('guestData', JSON.stringify(guestData));
    }
  }, [guestData, isGuest]);

  const setGuestMode = (enabled: boolean) => {
    setIsGuest(enabled);
    try {
      if (enabled) {
        sessionStorage.setItem(GUEST_MODE_KEY, '1');
      } else {
        sessionStorage.removeItem(GUEST_MODE_KEY);
      }
    } catch {
      // Session storage may be blocked; guest preview still works for this page load.
    }
    if (!enabled) {
      localStorage.removeItem('guestData');
    }
  };

  const addGuestProjectRun = (_projectRun: Omit<ProjectRun, 'id' | 'createdAt' | 'updatedAt'>) => {
    // Guest preview never persists a plan.
  };

  const updateGuestProjectRun = (_projectRun: ProjectRun) => {
    // Guest preview never persists a plan.
  };

  const deleteGuestProjectRun = (_projectRunId: string) => {
    // Guest preview never persists a plan.
  };

  const setGuestPreference = (key: string, value: any) => {
    setGuestData(prev => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        [key]: value
      }
    }));
  };

  const clearGuestData = () => {
    setGuestData({
      projectRuns: [],
      preferences: {},
      temporaryId: `guest_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    });
    localStorage.removeItem('guestData');
  };

  const transferGuestDataToUser = async (userId: string): Promise<GuestData> => {
    const dataToTransfer = { ...guestData };
    clearGuestData();
    setGuestMode(false);
    return dataToTransfer;
  };

  const value = {
    isGuest,
    guestData,
    setGuestMode,
    addGuestProjectRun,
    updateGuestProjectRun,
    deleteGuestProjectRun,
    setGuestPreference,
    clearGuestData,
    transferGuestDataToUser
  };

  return (
    <GuestContext.Provider value={value}>
      {children}
    </GuestContext.Provider>
  );
};