import { AppReference } from '@/interfaces/Project';

export const NATIVE_APPS: Record<string, Omit<AppReference, 'id'>> = {
  'project-kickoff': {
    appName: 'Project Kickoff',
    appType: 'native',
    icon: 'Rocket',
    description: 'Discover fit, goals, and planning tools to start your project',
    actionKey: 'project-kickoff',
    displayOrder: 0
  },
  'project-planning-wizard': {
    appName: 'Planning Studio',
    appType: 'native',
    icon: 'Layers',
    description: 'Plan your backlog in Planning Studio, then lock the baseline and start',
    actionKey: 'project-planning-wizard',
    displayOrder: 0.5
  },
  'project-customizer': {
    appName: 'Scope',
    appType: 'native',
    icon: 'Settings',
    description: 'Decide what work will actually be done in each space',
    actionKey: 'project-customizer',
    displayOrder: 1
  },
  'project-scheduler': {
    appName: 'Schedule',
    appType: 'native',
    icon: 'Calendar',
    description: 'Put a realistic timeline to the work',
    actionKey: 'project-scheduler',
    displayOrder: 2
  },
  'change-management': {
    appName: 'Change Management',
    appType: 'native',
    icon: 'GitBranch',
    description: 'Track scope, schedule, and budget changes after planning',
    actionKey: 'change-management',
    displayOrder: 2.25
  },
  'shopping-checklist': {
    appName: 'Shopping',
    appType: 'native',
    icon: 'ShoppingCart',
    description: 'Order tools and materials',
    actionKey: 'shopping-checklist',
    displayOrder: 3
  },
  'my-homes': {
    appName: 'My Homes',
    appType: 'native',
    icon: 'Home',
    description: 'Manage your home properties',
    actionKey: 'my-homes',
    displayOrder: 4
  },
  'my-profile': {
    appName: 'My Profile',
    appType: 'native',
    icon: 'User',
    description: 'View and edit your profile',
    actionKey: 'my-profile',
    displayOrder: 5
  },
  'my-tools': {
    appName: 'Tool Shed',
    appType: 'native',
    icon: 'Wrench',
    description: 'Manage your tool inventory',
    actionKey: 'my-tools',
    displayOrder: 6
  },
  'tool-access': {
    appName: 'Tool Rental',
    appType: 'native',
    icon: 'Hammer',
    description: 'Find tool rental locations and access options',
    actionKey: 'tool-access',
    displayOrder: 7,
    isBeta: true
  },
  'project-budgeting': {
    appName: 'Budget',
    appType: 'native',
    icon: 'DollarSign',
    description: 'Set budgets and track actual spending',
    actionKey: 'project-budgeting',
    displayOrder: 8
  },
  'project-performance': {
    appName: 'Project Performance',
    appType: 'native',
    icon: 'TrendingUp',
    description: 'View project performance dashboard',
    actionKey: 'project-performance',
    displayOrder: 9
  },
  'risk-management': {
    appName: 'Risk Radar',
    appType: 'native',
    icon: 'Shield',
    description: 'Identify, assess, and mitigate project risks',
    actionKey: 'risk-management',
    displayOrder: 10
  },
  'risk-dashboard': {
    appName: 'Risk Dashboard',
    appType: 'native',
    icon: 'Crosshair',
    description: 'Current risk level, top items, and impact for each of the four risk components',
    actionKey: 'risk-dashboard',
    displayOrder: 10.1
  },
  'risk-focus': {
    appName: 'Start Risk Radar',
    appType: 'native',
    icon: 'Crosshair',
    description: 'Start a project run dedicated to tracking risks for a template',
    actionKey: 'risk-focus',
    displayOrder: 10.25
  },
  'quality-check': {
    appName: 'Quality',
    appType: 'native',
    icon: 'CheckCircle',
    description: 'Verify workflow outputs are completed',
    actionKey: 'quality-check',
    displayOrder: 10.5
  },
  'after-action-review': {
    appName: 'After Action Review',
    appType: 'native',
    icon: 'ClipboardList',
    description: 'Capture what happened and what to change after the work',
    actionKey: 'after-action-review',
    displayOrder: 10.6
  },
  'communication-plan': {
    appName: 'Communication Plan',
    appType: 'native',
    icon: 'MessagesSquare',
    description:
      'Decide who gets updates, how often, and send email or copy summaries for group chat',
    actionKey: 'communication-plan',
    displayOrder: 10.65
  },
  'waste-removal': {
    appName: 'Waste Removal',
    appType: 'native',
    icon: 'Trash2',
    description: 'Reserve disposal planning for a run until waste tools ship',
    actionKey: 'waste-removal',
    displayOrder: 11
  }
};

export const getNativeAppById = (actionKey: string): AppReference | null => {
  const app = NATIVE_APPS[actionKey];
  if (!app) return null;
  
  return {
    id: `app-${actionKey}`,
    ...app
  };
};

export const getAllNativeApps = (): AppReference[] => {
  return Object.keys(NATIVE_APPS)
    .map(key => getNativeAppById(key))
    .filter((app): app is AppReference => app !== null)
    .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
};
