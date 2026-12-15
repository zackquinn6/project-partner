import { useCallback, useEffect, useMemo, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Dialog, DialogHeader, DialogTitle, DialogPortal, DialogOverlay } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import {
  belowAppHeaderCenteredWindowClasses,
} from '@/utils/responsive';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  MessagesSquare,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Download,
  Mail,
  Clock,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useProject } from '@/contexts/ProjectContext';
import { useAuth } from '@/contexts/AuthContext';
import { reportUserFacingError } from '@/utils/errorReporting';
import { appendSinglePlanningChangeEvent } from '@/utils/planningChangeTracking';
import { parseCustomizationDecisions } from '@/utils/customizationDecisions';
import { useSteppedAutoAdvance } from '@/hooks/useSteppedAutoAdvance';
import {
  TEMPLATE_KEYS,
  TEMPLATE_LABELS,
  TRIGGER_TYPES,
  TRIGGER_LABELS,
  DISRUPTION_TYPES,
  DISRUPTION_LABELS,
  type TemplateKey,
  type TriggerType,
  type DisruptionType,
  buildDraftContextFromRun,
  buildUpdateDraft,
  buildDisruptionDraft,
  templateKeyForTrigger,
} from './buildUpdateDraft';
import { PlanningToolWindowHeaderActions } from '@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import {
  PLANNING_TOOL_PRIMARY_CTA_CLASSNAME,
  PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME,
  PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
  PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';

type CommunicationMode = 'reminders' | 'automated';
type StakeholderPurpose = 'keep_informed' | 'ask_guidance';

type PlanRow = {
  id: string;
  project_run_id: string;
  enabled: boolean;
  communication_mode: CommunicationMode;
};

type StakeholderRow = {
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

type DisruptionWindowRow = {
  id: string;
  plan_id: string;
  disruption_type: DisruptionType;
  window_start: string;
  window_end: string;
  notes: string | null;
  linked_risk_id: string | null;
};

type ScheduleRow = {
  id: string;
  plan_id: string;
  stakeholder_id: string | null;
  template_key: string;
  cadence: string;
  next_due_at: string | null;
  last_sent_at: string | null;
};

type TriggerRow = {
  id: string;
  plan_id: string;
  trigger_type: string;
  enabled: boolean;
};

type LogRow = {
  id: string;
  channel: string;
  recipient_email: string | null;
  subject: string;
  body_text: string;
  template_key: string;
  sent_at: string;
};

type CommunicationPlanSectionKey =
  | 'overview'
  | 'people'
  | 'ask_guidance'
  | 'compose'
  | 'schedule'
  | 'triggers'
  | 'sent';

const PLAN_DISABLED_HINT =
  'Add Communication Plan in project planning to use this section.';

const AUTOMATION_OFF_HINT =
  'Automated schedules and progress triggers stay off in Reminders mode. Individual messages still work.';

type QuickAddPreset = {
  id: string;
  label: string;
  role_label: string;
  preferred_frequency: string;
  concerns: string[];
  delivery_method: 'email' | 'off_app';
  defaultName: string;
  purpose: StakeholderPurpose;
};

const CONCERN_OPTIONS: { id: string; label: string }[] = [
  { id: 'budget', label: 'Budget' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'decisions', label: 'Decisions' },
  { id: 'safety', label: 'Safety' },
  { id: 'access', label: 'Access to the space' },
  { id: 'noise_disruption', label: 'Noise / disruption' },
  { id: 'general', label: 'General updates' },
];

const ROLE_PRESETS: { value: string; label: string }[] = [
  { value: 'spouse_or_partner', label: 'Spouse or partner' },
  { value: 'sibling_co_owner', label: 'Sibling or co-owner' },
  { value: 'tenant', label: 'Tenant' },
  { value: 'friend', label: 'Friend' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'neighbor', label: 'Neighbor affected by work' },
  { value: 'other', label: 'Other' },
];

const FREQUENCY_OPTIONS: { value: string; label: string }[] = [
  { value: 'as_needed', label: 'As needed' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every two weeks' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'milestone', label: 'At milestones' },
];

/** One-tap people to keep informed (one-way updates). */
const QUICK_ADD_INFORMED_PRESETS: QuickAddPreset[] = [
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

/** One-tap people who can review progress and advise. */
const QUICK_ADD_GUIDANCE_PRESETS: QuickAddPreset[] = [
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

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function cadenceDays(freq: string): number | null {
  if (freq === 'weekly') return 7;
  if (freq === 'biweekly') return 14;
  if (freq === 'monthly') return 30;
  return null;
}

function cadenceFromFreq(freq: string): 'weekly' | 'biweekly' | 'monthly' | null {
  if (freq === 'weekly') return 'weekly';
  if (freq === 'biweekly') return 'biweekly';
  if (freq === 'monthly') return 'monthly';
  return null;
}

export interface CommunicationPlanWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When opened from Planning Studio, quiet inactive section pills. */
  fromPlanningWizard?: boolean;
}

export function CommunicationPlanWindow({
  open,
  onOpenChange,
  fromPlanningWizard: _fromPlanningWizard = false,
}: CommunicationPlanWindowProps) {
  const { user } = useAuth();
  const { currentProjectRun } = useProject();
  const runId = currentProjectRun?.id;

  const logCommunicationChange = useCallback(
    async (change_summary: string, change_detail?: Record<string, unknown>) => {
      if (!runId || !user?.id) return;
      await appendSinglePlanningChangeEvent({
        projectRunId: runId,
        userId: user.id,
        planningCompletedAt: currentProjectRun?.planningCompletedAt,
        event: {
          planning_tool: 'communication_plan',
          change_summary,
          change_detail: { kind: 'communication_plan', ...(change_detail ?? {}) },
        },
      });
    },
    [runId, user?.id, currentProjectRun?.planningCompletedAt],
  );

  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState<PlanRow | null>(null);
  const [stakeholders, setStakeholders] = useState<StakeholderRow[]>([]);
  const [scheduleItems, setScheduleItems] = useState<ScheduleRow[]>([]);
  const [triggers, setTriggers] = useState<TriggerRow[]>([]);
  const [disruptionWindows, setDisruptionWindows] = useState<DisruptionWindowRow[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [openRisks, setOpenRisks] = useState<
    { id: string; risk_title: string; status: string | null; risk_dimension: string | null }[]
  >([]);

  const [openSection, setOpenSection] = useState<CommunicationPlanSectionKey>('overview');
  const tabBodyPad = PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME;

  const [composeTemplate, setComposeTemplate] = useState<TemplateKey>('weekly_summary');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeStakeholderId, setComposeStakeholderId] = useState<string>('');

  const [stakeFormOpen, setStakeFormOpen] = useState(false);
  const [editingStakeholder, setEditingStakeholder] = useState<StakeholderRow | null>(null);
  const [sfPurpose, setSfPurpose] = useState<StakeholderPurpose>('keep_informed');
  const [sfName, setSfName] = useState('');
  const [sfRole, setSfRole] = useState('spouse_or_partner');
  const [sfRoleOtherText, setSfRoleOtherText] = useState('');
  const [sfConcerns, setSfConcerns] = useState<string[]>([]);
  const [sfFreq, setSfFreq] = useState('weekly');
  const [sfDelivery, setSfDelivery] = useState<'email' | 'off_app'>('email');
  const [sfEmail, setSfEmail] = useState('');

  const [disruptionFormType, setDisruptionFormType] = useState<DisruptionType | null>(null);
  const [dwStart, setDwStart] = useState('');
  const [dwEnd, setDwEnd] = useState('');
  const [dwNotes, setDwNotes] = useState('');
  const [linkRiskWindowId, setLinkRiskWindowId] = useState<string | null>(null);

  const draftCtx = useMemo(() => {
    if (!currentProjectRun) return null;
    const openTitles = openRisks.filter((r) => r.status !== 'closed');
    return buildDraftContextFromRun(currentProjectRun, openTitles);
  }, [currentProjectRun, openRisks]);

  const refreshOpenRisks = useCallback(async () => {
    if (!runId) {
      setOpenRisks([]);
      return;
    }
    const { data, error } = await supabase
      .from('project_run_risks')
      .select('id, risk_title, status, risk_dimension')
      .eq('project_run_id', runId);
    if (error) {
      console.error(error);
      setOpenRisks([]);
      return;
    }
    setOpenRisks(data ?? []);
  }, [runId]);

  const isAutomatedMode = plan?.communication_mode === 'automated';
  const informedStakeholders = useMemo(
    () => stakeholders.filter((s) => s.purpose !== 'ask_guidance'),
    [stakeholders],
  );
  const guidanceStakeholders = useMemo(
    () => stakeholders.filter((s) => s.purpose === 'ask_guidance'),
    [stakeholders],
  );

  const ensureTriggerRows = useCallback(async (planId: string) => {
    const rows = TRIGGER_TYPES.map((trigger_type) => ({
      plan_id: planId,
      trigger_type,
      enabled: false,
    }));
    const { error } = await supabase.from('communication_trigger_rules').insert(rows);
    if (error && error.code !== '23505') console.error('trigger seed', error);
  }, []);

  const normalizePlanRow = (row: {
    id: string;
    project_run_id: string;
    enabled: boolean;
    communication_mode?: string | null;
  }): PlanRow => ({
    id: row.id,
    project_run_id: row.project_run_id,
    enabled: row.enabled,
    communication_mode: row.communication_mode === 'automated' ? 'automated' : 'reminders',
  });

  const normalizeStakeholder = (row: StakeholderRow & { purpose?: string | null }): StakeholderRow => ({
    ...row,
    purpose: row.purpose === 'ask_guidance' ? 'ask_guidance' : 'keep_informed',
  });

  const loadAll = useCallback(async () => {
    if (!runId) {
      setPlan(null);
      setStakeholders([]);
      setScheduleItems([]);
      setTriggers([]);
      setDisruptionWindows([]);
      setLog([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      await refreshOpenRisks();

      const decisions = parseCustomizationDecisions(currentProjectRun?.customization_decisions);
      const selectedTools = decisions.selected_planning_tools;
      const inProjectPlanning =
        Array.isArray(selectedTools) &&
        selectedTools.some((tool) => tool === 'communication_plan');

      let { data: planRow, error: pErr } = await supabase
        .from('project_communication_plans')
        .select('id, project_run_id, enabled, communication_mode')
        .eq('project_run_id', runId)
        .maybeSingle();

      if (pErr) throw pErr;

      if (inProjectPlanning) {
        if (!planRow) {
          if (!user?.id) {
            setPlan(null);
            setStakeholders([]);
            setScheduleItems([]);
            setTriggers([]);
            setDisruptionWindows([]);
            setLog([]);
            return;
          }
          const { data: inserted, error: insertErr } = await supabase
            .from('project_communication_plans')
            .insert({
              project_run_id: runId,
              enabled: true,
              communication_mode: 'reminders',
            })
            .select('id, project_run_id, enabled, communication_mode')
            .single();
          if (insertErr) throw insertErr;
          planRow = inserted;
          await ensureTriggerRows(inserted.id);
          await logCommunicationChange('Communication plan enabled.', {
            action: 'enable',
            enabled: true,
            auto: true,
          });
        } else if (!planRow.enabled) {
          const { error: enableErr } = await supabase
            .from('project_communication_plans')
            .update({ enabled: true })
            .eq('id', planRow.id);
          if (enableErr) throw enableErr;
          planRow = { ...planRow, enabled: true };
          await logCommunicationChange('Communication plan enabled.', {
            action: 'enable',
            enabled: true,
            auto: true,
          });
        }
      }

      if (!planRow) {
        setPlan(null);
        setStakeholders([]);
        setScheduleItems([]);
        setTriggers([]);
        setDisruptionWindows([]);
        setLog([]);
        return;
      }

      setPlan(normalizePlanRow(planRow));

      const pid = planRow.id;

      const [stRes, schRes, trRes, dwRes, logRes] = await Promise.all([
        supabase
          .from('communication_stakeholders')
          .select('*')
          .eq('plan_id', pid)
          .order('sort_order', { ascending: true }),
        supabase
          .from('communication_schedule_items')
          .select('*')
          .eq('plan_id', pid)
          .order('next_due_at', { ascending: true }),
        supabase.from('communication_trigger_rules').select('*').eq('plan_id', pid),
        supabase
          .from('communication_disruption_windows')
          .select('id, plan_id, disruption_type, window_start, window_end, notes, linked_risk_id')
          .eq('plan_id', pid)
          .order('window_start', { ascending: true }),
        supabase
          .from('communication_outbound_log')
          .select('id, channel, recipient_email, subject, body_text, template_key, sent_at')
          .eq('project_run_id', runId)
          .order('sent_at', { ascending: false })
          .limit(100),
      ]);

      if (stRes.error) throw stRes.error;
      if (schRes.error) throw schRes.error;
      if (trRes.error) throw trRes.error;
      if (dwRes.error) throw dwRes.error;
      if (logRes.error) throw logRes.error;

      let triggerRows = (trRes.data ?? []) as TriggerRow[];
      if (triggerRows.length === 0) {
        await ensureTriggerRows(pid);
        const tr2 = await supabase.from('communication_trigger_rules').select('*').eq('plan_id', pid);
        if (!tr2.error && tr2.data) triggerRows = tr2.data as TriggerRow[];
      }

      setStakeholders(((stRes.data ?? []) as StakeholderRow[]).map(normalizeStakeholder));
      setScheduleItems((schRes.data ?? []) as ScheduleRow[]);
      setTriggers(triggerRows);
      setDisruptionWindows((dwRes.data ?? []) as DisruptionWindowRow[]);
      setLog((logRes.data ?? []) as LogRow[]);
    } catch (e) {
      console.error(e);
      toast.error('Could not load communication plan.');
    } finally {
      setLoading(false);
    }
  }, [
    runId,
    refreshOpenRisks,
    ensureTriggerRows,
    currentProjectRun?.customization_decisions,
    user?.id,
    logCommunicationChange,
  ]);

  useEffect(() => {
    if (open) void loadAll();
  }, [open, loadAll]);

  useEffect(() => {
    if (!draftCtx || composeSubject || composeBody) return;
    const { subject, body } = buildUpdateDraft(composeTemplate, draftCtx);
    setComposeSubject(subject);
    setComposeBody(body);
  }, [draftCtx, composeTemplate, composeSubject, composeBody]);

  const onComposeTemplateChange = (next: TemplateKey) => {
    setComposeTemplate(next);
    if (!draftCtx) return;
    const { subject, body } = buildUpdateDraft(next, draftCtx);
    setComposeSubject(subject);
    setComposeBody(body);
  };

  const setCommunicationMode = async (mode: CommunicationMode) => {
    if (!plan) return;
    if (plan.communication_mode === mode) return;
    const { error } = await supabase
      .from('project_communication_plans')
      .update({ communication_mode: mode })
      .eq('id', plan.id);
    if (error) {
      toast.error('Could not update communication mode.');
      return;
    }
    setPlan({ ...plan, communication_mode: mode });
    await logCommunicationChange(
      mode === 'automated' ? 'Communication mode set to automated.' : 'Communication mode set to reminders.',
      { action: 'communication_mode', mode },
    );
  };

  const openNewStakeholder = (purpose: StakeholderPurpose = 'keep_informed') => {
    setEditingStakeholder(null);
    setSfPurpose(purpose);
    setSfName('');
    setSfRole(purpose === 'ask_guidance' ? 'contractor' : 'spouse_or_partner');
    setSfRoleOtherText('');
    setSfConcerns(purpose === 'ask_guidance' ? ['timeline', 'decisions'] : ['general']);
    setSfFreq(purpose === 'ask_guidance' ? 'as_needed' : 'weekly');
    setSfDelivery('email');
    setSfEmail('');
    setStakeFormOpen(true);
  };

  const isQuickAddUniqueRole = (roleLabel: string) => roleLabel === 'spouse_or_partner';

  const hasQuickAddRole = (preset: QuickAddPreset) =>
    stakeholders.some((s) => s.role_label === preset.role_label && s.purpose === preset.purpose);

  const quickAddStakeholder = async (preset: QuickAddPreset) => {
    if (!plan) return;
    if (isQuickAddUniqueRole(preset.role_label) && hasQuickAddRole(preset)) {
      toast.error('Spouse is already on the plan.');
      return;
    }
    const sameRoleCount = stakeholders.filter(
      (s) => s.role_label === preset.role_label && s.purpose === preset.purpose,
    ).length;
    const displayName =
      sameRoleCount === 0 ? preset.defaultName : `${preset.defaultName} ${sameRoleCount + 1}`;
    const maxOrder = stakeholders.reduce((m, s) => Math.max(m, s.sort_order), -1);
    try {
      const { data, error } = await supabase
        .from('communication_stakeholders')
        .insert({
          plan_id: plan.id,
          display_name: displayName,
          role_label: preset.role_label,
          concerns: preset.concerns,
          preferred_frequency: preset.preferred_frequency,
          delivery_method: preset.delivery_method,
          email: null,
          sort_order: maxOrder + 1,
          purpose: preset.purpose,
        })
        .select('*')
        .single();
      if (error) throw error;
      if (!data) throw new Error('Quick-add returned no stakeholder row.');
      setStakeholders((prev) => [...prev, normalizeStakeholder(data as StakeholderRow)]);
      await logCommunicationChange('Stakeholder quick-added.', {
        action: 'stakeholder_quick_add',
        role_label: preset.role_label,
        preferred_frequency: preset.preferred_frequency,
        purpose: preset.purpose,
      });
    } catch (e) {
      console.error(e);
      toast.error('Could not add person.');
    }
  };

  const openEditStakeholder = (s: StakeholderRow) => {
    setEditingStakeholder(s);
    setSfPurpose(s.purpose === 'ask_guidance' ? 'ask_guidance' : 'keep_informed');
    setSfName(s.display_name);
    const preset = ROLE_PRESETS.some((r) => r.value === s.role_label);
    if (preset) {
      setSfRole(s.role_label);
      setSfRoleOtherText('');
    } else {
      setSfRole('other');
      setSfRoleOtherText(s.role_label);
    }
    setSfConcerns(s.concerns?.length ? s.concerns : ['general']);
    setSfFreq(s.preferred_frequency);
    setSfDelivery(s.delivery_method === 'off_app' ? 'off_app' : 'email');
    setSfEmail(s.email ?? '');
    setStakeFormOpen(true);
  };

  const saveStakeholder = async () => {
    if (!plan || !sfName.trim()) {
      toast.error('Name is required.');
      return;
    }
    const roleLabel =
      sfRole === 'other' ? (sfRoleOtherText.trim() || 'other') : sfRole;
    const delivery = sfDelivery;
    const emailVal = delivery === 'email' ? sfEmail.trim() : null;
    if (delivery === 'email' && !emailVal) {
      toast.error('Email is required for email delivery.');
      return;
    }

    try {
      if (editingStakeholder) {
        const { error } = await supabase
          .from('communication_stakeholders')
          .update({
            display_name: sfName.trim(),
            role_label: roleLabel,
            concerns: sfConcerns,
            preferred_frequency: sfFreq,
            delivery_method: delivery,
            email: emailVal,
            purpose: sfPurpose,
          })
          .eq('id', editingStakeholder.id);
        if (error) throw error;
      } else {
        const maxOrder = stakeholders.reduce((m, s) => Math.max(m, s.sort_order), -1);
        const { error } = await supabase.from('communication_stakeholders').insert({
          plan_id: plan.id,
          display_name: sfName.trim(),
          role_label: roleLabel,
          concerns: sfConcerns,
          preferred_frequency: sfFreq,
          delivery_method: delivery,
          email: emailVal,
          sort_order: maxOrder + 1,
          purpose: sfPurpose,
        });
        if (error) throw error;
      }
      await logCommunicationChange(
        editingStakeholder ? 'Stakeholder updated.' : 'Stakeholder added.',
        { action: editingStakeholder ? 'stakeholder_update' : 'stakeholder_insert', purpose: sfPurpose },
      );
      setStakeFormOpen(false);
      await loadAll();
    } catch (e) {
      console.error(e);
      toast.error('Could not save stakeholder.');
    }
  };

  const deleteStakeholder = async (id: string) => {
    const { error } = await supabase.from('communication_stakeholders').delete().eq('id', id);
    if (error) {
      toast.error('Could not remove stakeholder.');
      return;
    }
    await logCommunicationChange('Stakeholder removed.', { action: 'stakeholder_delete' });
        await loadAll();
  };

  const toggleTrigger = async (row: TriggerRow, enabled: boolean) => {
    if (!isAutomatedMode) {
      toast.error('Switch to Automated mode to use progress triggers.');
      return;
    }
    const { error } = await supabase
      .from('communication_trigger_rules')
      .update({ enabled })
      .eq('id', row.id);
    if (error) {
      toast.error('Could not update trigger.');
      return;
    }
    setTriggers((prev) => prev.map((t) => (t.id === row.id ? { ...t, enabled } : t)));
    await logCommunicationChange(
      enabled ? 'Communication trigger enabled.' : 'Communication trigger disabled.',
      { action: 'trigger', enabled },
    );
  };

  const openDisruptionForm = (type: DisruptionType) => {
    setDisruptionFormType(type);
    const start = new Date();
    start.setMinutes(0, 0, 0);
    const end = addDays(start, 1);
    const toLocalInput = (d: Date) => {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    setDwStart(toLocalInput(start));
    setDwEnd(toLocalInput(end));
    setDwNotes('');
  };

  const saveDisruptionWindow = async () => {
    if (!plan || !disruptionFormType) return;
    if (!dwStart || !dwEnd) {
      toast.error('Start and end are required.');
      return;
    }
    const startIso = new Date(dwStart).toISOString();
    const endIso = new Date(dwEnd).toISOString();
    if (new Date(endIso) < new Date(startIso)) {
      toast.error('End must be on or after start.');
      return;
    }
    try {
      const { error } = await supabase.from('communication_disruption_windows').insert({
        plan_id: plan.id,
        disruption_type: disruptionFormType,
        window_start: startIso,
        window_end: endIso,
        notes: dwNotes.trim() ? dwNotes.trim() : null,
      });
      if (error) throw error;
      await logCommunicationChange('Disruption window added.', {
        action: 'disruption_window_insert',
        disruption_type: disruptionFormType,
      });
      setDisruptionFormType(null);
      await loadAll();
    } catch (e) {
      console.error(e);
      toast.error('Could not save disruption window.');
    }
  };

  const deleteDisruptionWindow = async (id: string) => {
    const { error } = await supabase.from('communication_disruption_windows').delete().eq('id', id);
    if (error) {
      toast.error('Could not remove window.');
      return;
    }
    await logCommunicationChange('Disruption window removed.', { action: 'disruption_window_delete' });
    await loadAll();
  };

  const draftForDisruption = (row: DisruptionWindowRow) => {
    if (!draftCtx) return;
    const { subject, body } = buildDisruptionDraft(row.disruption_type, draftCtx, row);
    setComposeTemplate('heads_up');
    setComposeSubject(subject);
    setComposeBody(body);
    setOpenSection('compose');
  };

  const createRiskForDisruption = async (row: DisruptionWindowRow) => {
    if (!runId) return;
    const title = `${DISRUPTION_LABELS[row.disruption_type]} (${new Date(row.window_start).toLocaleDateString()} - ${new Date(row.window_end).toLocaleDateString()})`;
    const dimension = row.disruption_type === 'loud_noise' ? 'safety' : 'schedule';
    try {
      const { data: inserted, error } = await supabase
        .from('project_run_risks')
        .insert({
          project_run_id: runId,
          risk_title: title,
          risk_description: row.notes,
          risk_dimension: dimension,
          likelihood: 'medium',
          severity: 'medium',
          status: 'open',
          source: 'communication_plan',
        })
        .select('id')
        .single();
      if (error) throw error;
      const { error: linkErr } = await supabase
        .from('communication_disruption_windows')
        .update({ linked_risk_id: inserted.id })
        .eq('id', row.id);
      if (linkErr) throw linkErr;
      await logCommunicationChange('Disruption linked to new risk.', {
        action: 'disruption_create_risk',
        disruption_type: row.disruption_type,
        risk_id: inserted.id,
      });
      await loadAll();
    } catch (e) {
      console.error(e);
      toast.error('Could not create risk for this disruption.');
    }
  };

  const linkRiskToDisruption = async (windowId: string, riskId: string) => {
    const { error } = await supabase
      .from('communication_disruption_windows')
      .update({ linked_risk_id: riskId === '_none' ? null : riskId })
      .eq('id', windowId);
    if (error) {
      toast.error('Could not link risk.');
      return;
    }
    setLinkRiskWindowId(null);
    await logCommunicationChange('Disruption risk link updated.', {
      action: 'disruption_link_risk',
      risk_id: riskId === '_none' ? null : riskId,
    });
    await loadAll();
  };

  const autoGenerateSchedule = async () => {
    if (!plan) return;
    if (!isAutomatedMode) {
      toast.error('Switch to Automated mode to generate recurring schedules.');
      return;
    }
    if (informedStakeholders.length === 0) {
      toast.error('Add at least one person to keep informed before generating a schedule.');
      return;
    }
    try {
      const { error: delErr } = await supabase
        .from('communication_schedule_items')
        .delete()
        .eq('plan_id', plan.id);
      if (delErr) throw delErr;

      const now = new Date();
      const rows: {
        plan_id: string;
        stakeholder_id: string;
        template_key: string;
        cadence: string;
        next_due_at: string | null;
      }[] = [];

      for (const s of informedStakeholders) {
        const c = cadenceFromFreq(s.preferred_frequency);
        if (!c) continue;
        const days = cadenceDays(s.preferred_frequency);
        rows.push({
          plan_id: plan.id,
          stakeholder_id: s.id,
          template_key: 'weekly_summary',
          cadence: c,
          next_due_at: days != null ? addDays(now, days).toISOString() : null,
        });
      }

      if (rows.length === 0) {
        toast.error('No recurring frequencies to schedule.', {
          description: 'Choose weekly, biweekly, or monthly on stakeholders to get dated reminders.',
        });
        return;
      }

      const { error: insErr } = await supabase.from('communication_schedule_items').insert(rows);
      if (insErr) throw insErr;
      await logCommunicationChange('Communication schedule generated.', {
        action: 'schedule_generate',
        count: rows.length,
      });
      await loadAll();
      setOpenSection('schedule');
    } catch (e) {
      console.error(e);
      toast.error('Could not generate schedule.');
    }
  };

  const logOutboundCopy = async (stakeholderId: string | null, templateKey: string) => {
    if (!plan || !runId || !user?.id) return;
    const { error } = await supabase.from('communication_outbound_log').insert({
      plan_id: plan.id,
      project_run_id: runId,
      stakeholder_id: stakeholderId,
      channel: 'off_app_copy',
      recipient_email: null,
      subject: composeSubject.trim(),
      body_text: composeBody.trim(),
      template_key: templateKey,
      created_by_user_id: user.id,
    });
    if (error) {
      console.error(error);
      toast.error('Copied, but history log failed to save.');
      return;
    }
    await loadAll();
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(
        `${composeSubject}\n\n${composeBody}`,
      );
      const sid =
        composeStakeholderId && composeStakeholderId !== '_none'
          ? composeStakeholderId
          : null;
      await logOutboundCopy(sid, composeTemplate);
          } catch {
      toast.error('Clipboard not available.');
    }
  };

  const downloadTxt = () => {
    const blob = new Blob([`${composeSubject}\n\n${composeBody}`], {
      type: 'text/plain;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `project-update-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
      };

  const sendEmail = async () => {
    if (!plan || !runId || !composeStakeholderId || composeStakeholderId === '_none') {
      toast.error('Choose a stakeholder who receives email.');
      return;
    }
    const sh = stakeholders.find((s) => s.id === composeStakeholderId);
    if (!sh || sh.delivery_method !== 'email' || !sh.email) {
      toast.error('That stakeholder is not set up for email.');
      return;
    }
    const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>(
      'send-communication-plan-email',
      {
        body: {
          projectRunId: runId,
          planId: plan.id,
          stakeholderId: sh.id,
          subject: composeSubject.trim(),
          bodyText: composeBody.trim(),
          templateKey: composeTemplate,
        },
      },
    );
    if (error) {
      await reportUserFacingError({
        source: 'communication_plan',
        operation: 'send_update_email',
        userId: user?.id,
        projectRunId: runId,
        error,
        userMessage: 'Your update was not emailed, so this stakeholder has not been told yet.',
        notificationTitle: 'Update email not sent',
      });
      return;
    }
    if (data && typeof data === 'object' && 'error' in data && data.error) {
      await reportUserFacingError({
        source: 'communication_plan',
        operation: 'send_update_email',
        userId: user?.id,
        projectRunId: runId,
        error: data.error,
        userMessage: 'Your update was not emailed, so this stakeholder has not been told yet.',
        notificationTitle: 'Update email not sent',
      });
      return;
    }
        await loadAll();
    setOpenSection('sent');
  };

  const draftForTrigger = (tt: TriggerType) => {
    const tk = templateKeyForTrigger(tt);
    if (draftCtx) {
      const { subject, body } = buildUpdateDraft(tk, draftCtx);
      setComposeTemplate(tk);
      setComposeSubject(subject);
      setComposeBody(body);
    } else {
      setComposeTemplate(tk);
    }
    setOpenSection('compose');
  };

  const now = new Date();
  const dueItems = scheduleItems.filter(
    (s) => s.next_due_at && new Date(s.next_due_at) <= now,
  );
  const upcomingItems = scheduleItems.filter(
    (s) => s.next_due_at && new Date(s.next_due_at) > now,
  );

  const stakeholderName = (id: string | null) => {
    if (!id) return '-';
    return stakeholders.find((s) => s.id === id)?.display_name ?? '-';
  };

  const focusSection = (section: CommunicationPlanSectionKey) => () => setOpenSection(section);

  const setOpenSectionStable = useCallback((next: string) => {
    setOpenSection(next as CommunicationPlanSectionKey);
  }, []);

  const anyTriggerEnabled = triggers.some((t) => t.enabled);

  useSteppedAutoAdvance({
    enabled: open && !loading,
    activeStep: openSection,
    setActiveStep: setOpenSectionStable,
    steps: [
      { key: 'overview', isComplete: Boolean(plan?.communication_mode), next: 'people' },
      { key: 'people', isComplete: informedStakeholders.length > 0, next: 'ask_guidance' },
      { key: 'ask_guidance', isComplete: guidanceStakeholders.length > 0, next: 'compose' },
      // Compose stays open for drafting; send/download handlers move forward explicitly.
      {
        key: 'schedule',
        isComplete: isAutomatedMode && scheduleItems.length > 0,
        next: 'triggers',
      },
      {
        key: 'triggers',
        isComplete: isAutomatedMode ? anyTriggerEnabled : disruptionWindows.length > 0,
        next: 'sent',
      },
    ],
  });

  const openLinkableRisks = openRisks.filter((r) => r.status !== 'closed');

  const renderStakeholderList = (rows: StakeholderRow[]) =>
    rows.length === 0 ? null : (
      <>
        <div className="space-y-3 md:hidden">
          {rows.map((s) => (
            <Card key={s.id} className="border-border/70 bg-background">
              <CardContent className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{s.display_name}</div>
                    <div className="text-sm text-muted-foreground">
                      {ROLE_PRESETS.find((r) => r.value === s.role_label)?.label ?? s.role_label}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditStakeholder(s)} aria-label="Edit">
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => void deleteStakeholder(s.id)} aria-label="Remove">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="secondary">
                    {FREQUENCY_OPTIONS.find((f) => f.value === s.preferred_frequency)?.label ?? s.preferred_frequency}
                  </Badge>
                  <Badge variant="outline">
                    {s.delivery_method === 'email' ? 'Email' : 'Off-app copy'}
                  </Badge>
                </div>
                {s.email ? <p className="text-xs text-muted-foreground">{s.email}</p> : null}
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Channel</TableHead>
                <TableHead className="w-[100px]" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.display_name}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {ROLE_PRESETS.find((r) => r.value === s.role_label)?.label ?? s.role_label}
                  </TableCell>
                  <TableCell className="text-sm">
                    {FREQUENCY_OPTIONS.find((f) => f.value === s.preferred_frequency)?.label ?? s.preferred_frequency}
                  </TableCell>
                  <TableCell className="text-sm">
                    {s.delivery_method === 'email' ? (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="h-3.5 w-3.5" />
                        Email
                      </span>
                    ) : (
                      'Off-app (copy / paste)'
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEditStakeholder(s)} aria-label="Edit">
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => void deleteStakeholder(s.id)} aria-label="Remove">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </>
    );

  if (!currentProjectRun) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Content
            className={cn(
              'fixed z-50 rounded-lg border bg-background p-6 shadow-lg',
              'inset-4 flex max-h-[calc(100dvh-2rem)] flex-col overflow-auto md:inset-auto',
              belowAppHeaderCenteredWindowClasses,
            )}
          >
            <DialogHeader className={PLANNING_TOOL_WINDOW_HEADER_CLASSNAME}>
              <DialogTitle className={PLANNING_TOOL_WINDOW_TITLE_CLASSNAME}>Communication Plan</DialogTitle>
              <PlanningToolWindowHeaderActions
                onCancel={() => onOpenChange(false)}
                onSaveAndClose={() => onOpenChange(false)}
              />
            </DialogHeader>
            <p className={cn(PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME, PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME)}>
              Open a project from your dashboard first, then launch Communication Plan again.
            </p>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    );
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          className={cn(
            'fixed z-50 flex flex-col overflow-hidden border bg-background shadow-lg',
            'duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out',
            'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
            'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95',
            'inset-0 h-[100dvh] w-full max-h-[100dvh] max-w-full rounded-none',
            'md:inset-auto md:rounded-lg',
            belowAppHeaderCenteredWindowClasses,
          )}
        >
          <DialogHeader className={cn(PLANNING_TOOL_WINDOW_HEADER_CLASSNAME, 'shrink-0')}>
            <div className="min-w-0 flex-1 space-y-1">
              <DialogTitle
                className={cn(
                  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
                  'flex items-center gap-2'
                )}
              >
                <MessagesSquare className="h-5 w-5 shrink-0 text-primary md:h-6 md:w-6" aria-hidden />
                Communication Plan
              </DialogTitle>
              <p className={PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME}>
                Keep the right people in the loop.
              </p>
            </div>
            <PlanningToolWindowHeaderActions
              onCancel={() => onOpenChange(false)}
              onSaveAndClose={() => onOpenChange(false)}
            />
          </DialogHeader>

          <PlanningToolContextBanner projectRun={currentProjectRun} />

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {loading ? (
              <div className={tabBodyPad}>
                <p className="text-sm text-muted-foreground">Loading…</p>
              </div>
            ) : (
              <ScrollArea className="min-h-0 flex-1">
                <div
                  className={cn(
                    tabBodyPad,
                    'space-y-4 pt-3 md:pt-4'
                  )}
                >
                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'overview'}
                      onOpenChange={(next) => setOpenSection(next ? 'overview' : openSection === 'overview' ? 'people' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                1
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">Overview</h3>
                                <p className="text-xs text-muted-foreground">How much of this runs for you vs goes out automatically.</p>
                              </div>
                            </div>
                            {openSection === 'overview' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('overview')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : (
                              <>
                                <p className="text-sm text-muted-foreground">
                                  Staying in touch keeps you accountable to your goals - others are expecting updates and can help when you need them.
                                </p>
                                <div className="grid gap-3 md:grid-cols-2">
                                  <button
                                    type="button"
                                    className={cn(
                                      'rounded-lg border p-4 text-left transition-colors',
                                      plan.communication_mode === 'reminders'
                                        ? 'border-primary bg-primary/5'
                                        : 'border-border/70 hover:bg-muted/40',
                                    )}
                                    onClick={() => void setCommunicationMode('reminders')}
                                  >
                                    <div className="text-sm font-semibold">Reminders to myself</div>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      Progress cues and reminders to share with people you choose. Automated cadences and progress triggers stay off; you can still send individual messages.
                                    </p>
                                  </button>
                                  <button
                                    type="button"
                                    className={cn(
                                      'rounded-lg border p-4 text-left transition-colors',
                                      plan.communication_mode === 'automated'
                                        ? 'border-primary bg-primary/5'
                                        : 'border-border/70 hover:bg-muted/40',
                                    )}
                                    onClick={() => void setCommunicationMode('automated')}
                                  >
                                    <div className="text-sm font-semibold">Automated</div>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      Set who needs to know and when recurring updates and progress triggers should go out.
                                    </p>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>

                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'people'}
                      onOpenChange={(next) => setOpenSection(next ? 'people' : openSection === 'people' ? 'ask_guidance' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                2
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">People</h3>
                                <p className="text-xs text-muted-foreground">One-way updates - neighbors, tenants, status recipients.</p>
                              </div>
                            </div>
                            {openSection === 'people' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('people')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : (
                              <>
                                <p className="text-sm text-muted-foreground">
                                  Example: &quot;Hey neighbor, we&apos;ll be busy for the next 2 days with demo and loud noise.&quot;
                                </p>
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div className="space-y-2">
                                    <p className="text-xs font-medium text-muted-foreground">Quick-add</p>
                                    <div className="flex flex-wrap gap-2">
                                      {QUICK_ADD_INFORMED_PRESETS.map((preset) => {
                                        const freqLabel =
                                          FREQUENCY_OPTIONS.find((f) => f.value === preset.preferred_frequency)
                                            ?.label ?? preset.preferred_frequency;
                                        const uniqueTaken =
                                          isQuickAddUniqueRole(preset.role_label) && hasQuickAddRole(preset);
                                        return (
                                          <Button
                                            key={preset.id}
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={uniqueTaken}
                                            onClick={() => void quickAddStakeholder(preset)}
                                          >
                                            {preset.label}
                                            <span className="ml-1.5 font-normal text-muted-foreground">
                                              {freqLabel}
                                            </span>
                                          </Button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <Button size="sm" className="shrink-0 self-start" onClick={() => openNewStakeholder('keep_informed')}>
                                    <Plus className="mr-1 h-4 w-4" />
                                    Add person
                                  </Button>
                                </div>
                                {renderStakeholderList(informedStakeholders)}
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>

                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'ask_guidance'}
                      onOpenChange={(next) => setOpenSection(next ? 'ask_guidance' : openSection === 'ask_guidance' ? 'compose' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                3
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">Ask for guidance</h3>
                                <p className="text-xs text-muted-foreground">People who can review progress and advise - not one-way FYIs.</p>
                              </div>
                            </div>
                            {openSection === 'ask_guidance' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('ask_guidance')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : (
                              <>
                                <p className="text-sm text-muted-foreground">
                                  Example: &quot;Hey contractor friend, I&apos;m a week late finishing prep - could use some advice.&quot;
                                </p>
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                  <div className="space-y-2">
                                    <p className="text-xs font-medium text-muted-foreground">Quick-add</p>
                                    <div className="flex flex-wrap gap-2">
                                      {QUICK_ADD_GUIDANCE_PRESETS.map((preset) => {
                                        const freqLabel =
                                          FREQUENCY_OPTIONS.find((f) => f.value === preset.preferred_frequency)
                                            ?.label ?? preset.preferred_frequency;
                                        return (
                                          <Button
                                            key={preset.id}
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => void quickAddStakeholder(preset)}
                                          >
                                            {preset.label}
                                            <span className="ml-1.5 font-normal text-muted-foreground">
                                              {freqLabel}
                                            </span>
                                          </Button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <Button size="sm" className="shrink-0 self-start" onClick={() => openNewStakeholder('ask_guidance')}>
                                    <Plus className="mr-1 h-4 w-4" />
                                    Add advisor
                                  </Button>
                                </div>
                                {renderStakeholderList(guidanceStakeholders)}
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>

                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'compose'}
                      onOpenChange={(next) => setOpenSection(next ? 'compose' : openSection === 'compose' ? 'schedule' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                4
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">Compose & send</h3>
                                <p className="text-xs text-muted-foreground">Draft once, then email or copy anywhere.</p>
                              </div>
                            </div>
                            {openSection === 'compose' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('compose')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : (
                              <>
                                <div className="grid gap-4 lg:grid-cols-2">
                                  <div className="space-y-2">
                                    <Label>Template</Label>
                                    <Select value={composeTemplate} onValueChange={(v) => onComposeTemplateChange(v as TemplateKey)}>
                                      <SelectTrigger>
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent className="max-h-72">
                                        {TEMPLATE_KEYS.map((k) => (
                                          <SelectItem key={k} value={k}>
                                            {TEMPLATE_LABELS[k]}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  <div className="space-y-2">
                                    <Label>Stakeholder</Label>
                                    <Select value={composeStakeholderId || '_none'} onValueChange={setComposeStakeholderId}>
                                      <SelectTrigger>
                                        <SelectValue placeholder="Choose recipient" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="_none">-</SelectItem>
                                        {stakeholders.map((s) => (
                                          <SelectItem key={s.id} value={s.id}>
                                            {s.display_name}
                                            {s.purpose === 'ask_guidance' ? ' (guidance)' : ''}
                                            {s.delivery_method === 'email' ? ` (${s.email})` : ''}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                </div>
                                <div className="space-y-2">
                                  <Label>Subject</Label>
                                  <Input value={composeSubject} onChange={(e) => setComposeSubject(e.target.value)} />
                                </div>
                                <div className="space-y-2">
                                  <Label>Message</Label>
                                  <Textarea className="min-h-[220px] font-sans text-sm" value={composeBody} onChange={(e) => setComposeBody(e.target.value)} />
                                  <p className="text-xs text-muted-foreground">
                                    Filled from your tasks, schedule, budget, and risks - edit before sending.
                                  </p>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-3">
                                  <Button
                                    onClick={() => void sendEmail()}
                                    className={PLANNING_TOOL_PRIMARY_CTA_CLASSNAME}
                                    disabled={
                                      !composeStakeholderId ||
                                      composeStakeholderId === '_none' ||
                                      stakeholders.find((x) => x.id === composeStakeholderId)?.delivery_method !== 'email'
                                    }
                                  >
                                    <Mail className="mr-2 h-4 w-4" />
                                    Send email
                                  </Button>
                                  <Button variant="outline" onClick={() => void copyToClipboard()}>
                                    <Copy className="mr-2 h-4 w-4" />
                                    Copy for group chat
                                  </Button>
                                  <Button variant="outline" onClick={downloadTxt}>
                                    <Download className="mr-2 h-4 w-4" />
                                    Export .txt
                                  </Button>
                                </div>
                                <div className="rounded-md border border-dashed p-3 opacity-60">
                                  <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                                    Text message
                                    <Badge variant="outline">Coming soon</Badge>
                                  </div>
                                  <Button size="sm" disabled variant="secondary">
                                    Send SMS
                                  </Button>
                                </div>
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>

                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'schedule'}
                      onOpenChange={(next) => setOpenSection(next ? 'schedule' : openSection === 'schedule' ? 'triggers' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                5
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">Schedule</h3>
                                <p className="text-xs text-muted-foreground">Auto-build reminders from stakeholder frequency.</p>
                              </div>
                            </div>
                            {openSection === 'schedule' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('schedule')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : !isAutomatedMode ? (
                              <p className="text-sm text-muted-foreground">{AUTOMATION_OFF_HINT}</p>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Clock className="h-4 w-4" />
                                    Timeline from stakeholder frequencies (weekly / biweekly / monthly).
                                  </p>
                                  <Button size="sm" variant="secondary" onClick={() => void autoGenerateSchedule()}>
                                    Regenerate
                                  </Button>
                                </div>
                                {scheduleItems.length === 0 ? (
                                  <p className="text-sm text-muted-foreground">
                                    No rows yet. Add people with a recurring frequency, then regenerate.
                                  </p>
                                ) : (
                                  <>
                                    <div className="space-y-3 md:hidden">
                                      {[...dueItems, ...upcomingItems].map((item) => (
                                        <Card key={item.id} className="border-border/70 bg-background">
                                          <CardContent className="space-y-2 p-4">
                                            <div className="flex items-start justify-between gap-2">
                                              <div className="font-medium">{stakeholderName(item.stakeholder_id)}</div>
                                              {item.next_due_at && new Date(item.next_due_at) <= now ? (
                                                <Badge variant="destructive">Due</Badge>
                                              ) : null}
                                            </div>
                                            <div className="text-sm text-muted-foreground">
                                              {TEMPLATE_LABELS[item.template_key as TemplateKey] ?? item.template_key}
                                            </div>
                                            <div className="text-xs text-muted-foreground">Cadence: {item.cadence}</div>
                                            <div className="text-xs">Next due: {item.next_due_at ? new Date(item.next_due_at).toLocaleString() : '-'}</div>
                                            <div className="text-xs text-muted-foreground">Last sent: {item.last_sent_at ? new Date(item.last_sent_at).toLocaleString() : '-'}</div>
                                          </CardContent>
                                        </Card>
                                      ))}
                                    </div>
                                    <div className="hidden overflow-x-auto md:block">
                                      <Table>
                                        <TableHeader>
                                          <TableRow>
                                            <TableHead>Person</TableHead>
                                            <TableHead>Template</TableHead>
                                            <TableHead>Cadence</TableHead>
                                            <TableHead>Next due</TableHead>
                                            <TableHead>Last sent</TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {[...dueItems, ...upcomingItems].map((item) => (
                                            <TableRow key={item.id}>
                                              <TableCell>{stakeholderName(item.stakeholder_id)}</TableCell>
                                              <TableCell className="text-sm">{TEMPLATE_LABELS[item.template_key as TemplateKey] ?? item.template_key}</TableCell>
                                              <TableCell className="text-sm capitalize">{item.cadence}</TableCell>
                                              <TableCell className="text-sm">
                                                {item.next_due_at ? new Date(item.next_due_at).toLocaleString() : '-'}
                                                {item.next_due_at && new Date(item.next_due_at) <= now ? <Badge className="ml-2" variant="destructive">Due</Badge> : null}
                                              </TableCell>
                                              <TableCell className="text-sm text-muted-foreground">
                                                {item.last_sent_at ? new Date(item.last_sent_at).toLocaleString() : '-'}
                                              </TableCell>
                                            </TableRow>
                                          ))}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>

                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'triggers'}
                      onOpenChange={(next) => setOpenSection(next ? 'triggers' : openSection === 'triggers' ? 'sent' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                6
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">Triggers</h3>
                                <p className="text-xs text-muted-foreground">Living disruptions and project moments to communicate.</p>
                              </div>
                            </div>
                            {openSection === 'triggers' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('triggers')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : (
                              <>
                                <div className="space-y-3">
                                  <h4 className="text-sm font-semibold">Living disruptions</h4>
                                  <p className="text-sm text-muted-foreground">
                                    Schedule when noise, water, or facilities will be affected, draft a heads-up, and optionally link a project risk.
                                  </p>
                                  {DISRUPTION_TYPES.map((dtype) => {
                                    const windows = disruptionWindows.filter((w) => w.disruption_type === dtype);
                                    return (
                                      <Card key={dtype} className="border-border/70 bg-background">
                                        <CardContent className="space-y-3 p-4">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="font-medium">{DISRUPTION_LABELS[dtype]}</div>
                                            <Button type="button" size="sm" variant="outline" onClick={() => openDisruptionForm(dtype)}>
                                              <Plus className="mr-1 h-4 w-4" />
                                              Add window
                                            </Button>
                                          </div>
                                          {windows.length === 0 ? (
                                            <p className="text-xs text-muted-foreground">No windows scheduled.</p>
                                          ) : (
                                            <div className="space-y-2">
                                              {windows.map((w) => (
                                                <div key={w.id} className="rounded-md border border-border/60 p-3 space-y-2">
                                                  <div className="text-sm">
                                                    {new Date(w.window_start).toLocaleString()} - {new Date(w.window_end).toLocaleString()}
                                                  </div>
                                                  {w.notes ? <p className="text-xs text-muted-foreground">{w.notes}</p> : null}
                                                  {w.linked_risk_id ? (
                                                    <Badge variant="secondary" className="text-xs">
                                                      Risk linked
                                                    </Badge>
                                                  ) : null}
                                                  <div className="flex flex-wrap gap-2">
                                                    <Button type="button" size="sm" variant="outline" onClick={() => draftForDisruption(w)}>
                                                      Draft update
                                                    </Button>
                                                    {!w.linked_risk_id ? (
                                                      <Button type="button" size="sm" variant="secondary" onClick={() => void createRiskForDisruption(w)}>
                                                        Create risk
                                                      </Button>
                                                    ) : null}
                                                    <Button type="button" size="sm" variant="outline" onClick={() => setLinkRiskWindowId(w.id)}>
                                                      Link risk
                                                    </Button>
                                                    <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => void deleteDisruptionWindow(w.id)}>
                                                      Remove
                                                    </Button>
                                                  </div>
                                                  {linkRiskWindowId === w.id ? (
                                                    <Select
                                                      value={w.linked_risk_id ?? '_none'}
                                                      onValueChange={(v) => void linkRiskToDisruption(w.id, v)}
                                                    >
                                                      <SelectTrigger>
                                                        <SelectValue placeholder="Choose open risk" />
                                                      </SelectTrigger>
                                                      <SelectContent>
                                                        <SelectItem value="_none">No linked risk</SelectItem>
                                                        {openLinkableRisks.map((r) => (
                                                          <SelectItem key={r.id} value={r.id}>
                                                            {r.risk_title}
                                                          </SelectItem>
                                                        ))}
                                                      </SelectContent>
                                                    </Select>
                                                  ) : null}
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </CardContent>
                                      </Card>
                                    );
                                  })}
                                </div>

                                <div className="space-y-3 pt-2">
                                  <h4 className="text-sm font-semibold">Progress triggers</h4>
                                  {!isAutomatedMode ? (
                                    <p className="text-sm text-muted-foreground">{AUTOMATION_OFF_HINT}</p>
                                  ) : (
                                    <>
                                      <p className="text-sm text-muted-foreground">
                                        When something happens, open here and draft an update with one tap.
                                      </p>
                                      <div className="space-y-3">
                                        {TRIGGER_TYPES.map((tt) => {
                                          const row = triggers.find((t) => t.trigger_type === tt);
                                          if (!row) return null;
                                          return (
                                            <Card key={tt} className="border-border/70 bg-background">
                                              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0 flex-1">
                                                  <div className="font-medium">{TRIGGER_LABELS[tt]}</div>
                                                </div>
                                                <div className="flex items-center gap-3">
                                                  <Switch checked={row.enabled} onCheckedChange={(v) => void toggleTrigger(row, v)} aria-label={`Enable ${tt}`} />
                                                  <Button variant="outline" size="sm" onClick={() => draftForTrigger(tt)}>
                                                    Draft update
                                                  </Button>
                                                </div>
                                              </CardContent>
                                            </Card>
                                          );
                                        })}
                                      </div>
                                    </>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>

                  <Card className="border-border/70 shadow-sm">
                    <Collapsible
                      open={openSection === 'sent'}
                      onOpenChange={(next) => setOpenSection(next ? 'sent' : openSection === 'sent' ? 'overview' : openSection)}
                    >
                      <CardContent className="space-y-4 p-4">
                        <CollapsibleTrigger asChild>
                          <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3">
                              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                                7
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold">Sent & copied</h3>
                                <p className="text-xs text-muted-foreground">Review recent outbound history for this run.</p>
                              </div>
                            </div>
                            {openSection === 'sent' ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4 pt-1" onPointerDownCapture={focusSection('sent')}>
                            {!plan?.enabled ? (
                              <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                            ) : log.length === 0 ? (
                              <p className="text-sm text-muted-foreground">
                                Sent emails and off-app copies you log from Compose appear here.
                              </p>
                            ) : (
                              <>
                                <div className="space-y-3 md:hidden">
                                  {log.map((row) => (
                                    <Card key={row.id} className="border-border/70 bg-background">
                                      <CardContent className="space-y-2 p-4">
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0 flex-1 font-medium">{row.subject}</div>
                                          <Badge variant="outline">{row.channel === 'email' ? 'Email' : 'Copied'}</Badge>
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                          {TEMPLATE_LABELS[row.template_key as TemplateKey] ?? row.template_key}
                                        </div>
                                        <div className="text-xs text-muted-foreground">{new Date(row.sent_at).toLocaleString()}</div>
                                      </CardContent>
                                    </Card>
                                  ))}
                                </div>
                                <div className="hidden overflow-x-auto md:block">
                                  <Table>
                                    <TableHeader>
                                      <TableRow>
                                        <TableHead>When</TableHead>
                                        <TableHead>Channel</TableHead>
                                        <TableHead>Subject</TableHead>
                                        <TableHead>Template</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {log.map((row) => (
                                        <TableRow key={row.id}>
                                          <TableCell className="whitespace-nowrap text-sm">{new Date(row.sent_at).toLocaleString()}</TableCell>
                                          <TableCell className="text-sm">{row.channel === 'email' ? 'Email' : 'Copied (off-app)'}</TableCell>
                                          <TableCell className="max-w-[200px] truncate text-sm">{row.subject}</TableCell>
                                          <TableCell className="text-sm text-muted-foreground">
                                            {TEMPLATE_LABELS[row.template_key as TemplateKey] ?? row.template_key}
                                          </TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                </div>
                              </>
                            )}
                          </div>
                        </CollapsibleContent>
                      </CardContent>
                    </Collapsible>
                  </Card>
                </div>
              </ScrollArea>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>

      <Dialog open={stakeFormOpen} onOpenChange={setStakeFormOpen}>
        <DialogPortal>
          <DialogOverlay className="z-[60]" />
          <DialogPrimitive.Content
            className={cn(
              'fixed left-[50%] top-[50%] z-[61] w-[min(96vw,440px)] translate-x-[-50%] translate-y-[-50%] rounded-lg border bg-background p-6 shadow-lg',
            )}
          >
            <DialogHeader>
              <DialogTitle>
                {editingStakeholder
                  ? 'Edit person'
                  : sfPurpose === 'ask_guidance'
                    ? 'Add advisor'
                    : 'Add person'}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Purpose</Label>
                <Select
                  value={sfPurpose}
                  onValueChange={(v) => setSfPurpose(v as StakeholderPurpose)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="keep_informed">Keep informed (one-way)</SelectItem>
                    <SelectItem value="ask_guidance">Ask for guidance</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Name</Label>
                <Input value={sfName} onChange={(e) => setSfName(e.target.value)} placeholder="Alex" />
              </div>
              <div className="space-y-2">
                <Label>Relationship</Label>
                <Select value={sfRole} onValueChange={setSfRole}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLE_PRESETS.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {sfRole === 'other' && (
                <div className="space-y-2">
                  <Label>Describe the relationship</Label>
                  <Input
                    value={sfRoleOtherText}
                    onChange={(e) => setSfRoleOtherText(e.target.value)}
                    placeholder="e.g. Adult child who co-signed"
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label>They care about</Label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CONCERN_OPTIONS.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={sfConcerns.includes(c.id)}
                        onCheckedChange={(chk) => {
                          if (chk === true) setSfConcerns((prev) => [...new Set([...prev, c.id])]);
                          else setSfConcerns((prev) => prev.filter((x) => x !== c.id));
                        }}
                      />
                      {c.label}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>How often to update them</Label>
                <Select value={sfFreq} onValueChange={setSfFreq}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {FREQUENCY_OPTIONS.map((f) => (
                      <SelectItem key={f.value} value={f.value}>
                        {f.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Delivery</Label>
                <Select
                  value={sfDelivery}
                  onValueChange={(v) => setSfDelivery(v as 'email' | 'off_app')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email (from the app)</SelectItem>
                    <SelectItem value="off_app">Off-app - I’ll copy into my own app</SelectItem>
                    <SelectItem value="sms" disabled>
                      Text message - Coming soon
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {sfDelivery === 'email' && (
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={sfEmail}
                    onChange={(e) => setSfEmail(e.target.value)}
                    placeholder="name@example.com"
                  />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setStakeFormOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => void saveStakeholder()}>Save</Button>
            </div>
            <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100">
              <span className="sr-only">Close</span>
              <span aria-hidden>×</span>
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>

      <Dialog
        open={disruptionFormType !== null}
        onOpenChange={(next) => {
          if (!next) setDisruptionFormType(null);
        }}
      >
        <DialogPortal>
          <DialogOverlay className="z-[60]" />
          <DialogPrimitive.Content
            className={cn(
              'fixed left-[50%] top-[50%] z-[61] w-[min(96vw,440px)] translate-x-[-50%] translate-y-[-50%] rounded-lg border bg-background p-6 shadow-lg',
            )}
          >
            <DialogHeader>
              <DialogTitle>
                {disruptionFormType ? `Schedule ${DISRUPTION_LABELS[disruptionFormType].toLowerCase()}` : 'Schedule disruption'}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="dw-start">Starts</Label>
                <Input
                  id="dw-start"
                  type="datetime-local"
                  value={dwStart}
                  onChange={(e) => setDwStart(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dw-end">Ends</Label>
                <Input
                  id="dw-end"
                  type="datetime-local"
                  value={dwEnd}
                  onChange={(e) => setDwEnd(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dw-notes">Notes</Label>
                <Textarea
                  id="dw-notes"
                  value={dwNotes}
                  onChange={(e) => setDwNotes(e.target.value)}
                  placeholder="What neighbors or housemates should know"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDisruptionFormType(null)}>
                Cancel
              </Button>
              <Button onClick={() => void saveDisruptionWindow()}>Save window</Button>
            </div>
            <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100">
              <span className="sr-only">Close</span>
              <span aria-hidden>×</span>
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </>
  );
}
