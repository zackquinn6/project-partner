import type { DisruptionType } from './buildUpdateDraft';

export type CommunicationMode = 'reminders' | 'automated';
export type StakeholderPurpose = 'keep_informed' | 'ask_guidance';

export type PlanRow = {
  id: string;
  project_run_id: string;
  enabled: boolean;
  communication_mode: CommunicationMode;
};

export type StakeholderRow = {
  id: string;
  plan_id: string;
  display_name: string;
  role_label: string;
  concerns: string[];
  preferred_frequency: string;
  delivery_method: string;
  email: string | null;
  sort_order: number;
  purpose: StakeholderPurpose;
};

export type DisruptionWindowRow = {
  id: string;
  plan_id: string;
  disruption_type: DisruptionType;
  window_start: string;
  window_end: string;
  notes: string | null;
  linked_risk_id: string | null;
  schedule_event_id: string | null;
  notified_at: string | null;
};

export type ScheduleRow = {
  id: string;
  plan_id: string;
  stakeholder_id: string | null;
  template_key: string;
  cadence: string;
  next_due_at: string | null;
  last_sent_at: string | null;
};

export type TriggerRow = {
  id: string;
  plan_id: string;
  trigger_type: string;
  enabled: boolean;
};

export type LogRow = {
  id: string;
  channel: string;
  recipient_email: string | null;
  subject: string;
  body_text: string;
  template_key: string;
  sent_at: string;
};

export type RiskShareRow = {
  id: string;
  plan_id: string;
  risk_id: string;
  stakeholder_id: string;
  share_level: 'heads_up' | 'ask_guidance';
  shared_at: string | null;
  created_at: string;
  risk_title?: string | null;
};

export type CommunicationPlanSectionKey = 'this_week' | 'people' | 'share' | 'advanced';

export type AdvancedSubKey =
  | 'cadence'
  | 'disruptions'
  | 'risk_shares'
  | 'progress_triggers'
  | '';

export type QuickAddPreset = {
  id: string;
  label: string;
  role_label: string;
  preferred_frequency: string;
  concerns: string[];
  delivery_method: 'email' | 'off_app';
  defaultName: string;
  purpose: StakeholderPurpose;
};

export const PLAN_DISABLED_HINT =
  'Add Communication Plan in project planning to use this section.';

export const AUTOMATION_OFF_HINT =
  'Off because this plan is set to Reminders. Switch it to Automated under People to use this. You can still send messages yourself.';

export const CONCERN_OPTIONS: { id: string; label: string }[] = [
  { id: 'budget', label: 'Budget' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'decisions', label: 'Decisions' },
  { id: 'safety', label: 'Safety' },
  { id: 'access', label: 'Access to the space' },
  { id: 'noise_disruption', label: 'Noise / disruption' },
  { id: 'general', label: 'General updates' },
];

export const ROLE_PRESETS: { value: string; label: string }[] = [
  { value: 'spouse_or_partner', label: 'Spouse or partner' },
  { value: 'sibling_co_owner', label: 'Sibling or co-owner' },
  { value: 'tenant', label: 'Tenant' },
  { value: 'friend', label: 'Friend' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'neighbor', label: 'Neighbor affected by work' },
  { value: 'other', label: 'Other' },
];

export const FREQUENCY_OPTIONS: { value: string; label: string }[] = [
  { value: 'as_needed', label: 'As needed' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every two weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'milestone', label: 'At milestones' },
];

export const QUICK_ADD_INFORMED_PRESETS: QuickAddPreset[] = [
  {
    id: 'neighbor',
    label: 'Neighbor',
    role_label: 'neighbor',
    preferred_frequency: 'as_needed',
    concerns: ['noise_disruption', 'access', 'safety'],
    delivery_method: 'off_app',
    defaultName: 'Neighbor',
    purpose: 'keep_informed',
  },
  {
    id: 'spouse',
    label: 'Spouse',
    role_label: 'spouse_or_partner',
    preferred_frequency: 'weekly',
    concerns: ['budget', 'timeline', 'decisions', 'general'],
    delivery_method: 'off_app',
    defaultName: 'Spouse',
    purpose: 'keep_informed',
  },
  {
    id: 'tenant',
    label: 'Tenant',
    role_label: 'tenant',
    preferred_frequency: 'as_needed',
    concerns: ['access', 'noise_disruption', 'timeline', 'safety'],
    delivery_method: 'off_app',
    defaultName: 'Tenant',
    purpose: 'keep_informed',
  },
  {
    id: 'friend',
    label: 'Friend',
    role_label: 'friend',
    preferred_frequency: 'milestone',
    concerns: ['general', 'timeline'],
    delivery_method: 'off_app',
    defaultName: 'Friend',
    purpose: 'keep_informed',
  },
];

export const QUICK_ADD_GUIDANCE_PRESETS: QuickAddPreset[] = [
  {
    id: 'contractor_friend',
    label: 'Contractor friend',
    role_label: 'contractor',
    preferred_frequency: 'as_needed',
    concerns: ['timeline', 'decisions', 'budget', 'safety'],
    delivery_method: 'off_app',
    defaultName: 'Contractor friend',
    purpose: 'ask_guidance',
  },
  {
    id: 'experienced_friend',
    label: 'Experienced friend',
    role_label: 'friend',
    preferred_frequency: 'weekly',
    concerns: ['timeline', 'decisions', 'general'],
    delivery_method: 'off_app',
    defaultName: 'Experienced friend',
    purpose: 'ask_guidance',
  },
  {
    id: 'co_owner_advisor',
    label: 'Co-owner',
    role_label: 'sibling_co_owner',
    preferred_frequency: 'weekly',
    concerns: ['budget', 'timeline', 'decisions'],
    delivery_method: 'off_app',
    defaultName: 'Co-owner',
    purpose: 'ask_guidance',
  },
];
