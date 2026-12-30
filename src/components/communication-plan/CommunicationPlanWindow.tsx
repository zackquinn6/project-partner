import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  CalendarDays,
  ShieldAlert,
  Check,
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
  type AudienceContext,
  type SelectedRiskSnippet,
  buildDraftContextFromRun,
  buildUpdateDraft,
  buildDisruptionDraft,
  templateKeyForTrigger,
  upcomingScheduleBlocksFromRun,
} from './buildUpdateDraft';
import {
  buildCommunicationObligations,
  advanceDueAt,
  suggestDisruptionRecipients,
  DISRUPTION_LEAD_DAYS,
  type CommunicationObligation,
  type ObligationStatus,
} from './buildCommunicationObligations';
import {
  PLAN_DISABLED_HINT,
  AUTOMATION_OFF_HINT,
  CONCERN_OPTIONS,
  ROLE_PRESETS,
  FREQUENCY_OPTIONS,
  QUICK_ADD_INFORMED_PRESETS,
  QUICK_ADD_GUIDANCE_PRESETS,
  type CommunicationMode,
  type StakeholderPurpose,
  type PlanRow,
  type StakeholderRow,
  type DisruptionWindowRow,
  type ScheduleRow,
  type TriggerRow,
  type LogRow,
  type RiskShareRow,
  type CommunicationPlanSectionKey,
  type AdvancedSubKey,
  type QuickAddPreset,
} from './communicationPlanTypes';
import { PlanningToolWindowHeaderActions } from '@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import { loadRunBudgetLines, type RunBudgetLine } from '@/utils/projectBudgetSync';
import {
  PLANNING_TOOL_PRIMARY_CTA_CLASSNAME,
  PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME,
  PLANNING_TOOL_WINDOW_HEADER_CLASSNAME,
  PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';

type RunRiskRow = {
  id: string;
  risk_title: string;
  status: string | null;
  risk_dimension: string | null;
  risk_description: string | null;
  impact: string | null;
};

/** The row a successful send, copy, or Mark shared closes out. */
type LoopTarget =
  | { kind: 'cadence'; scheduleItemId: string }
  | { kind: 'disruption_notice'; disruptionWindowId: string }
  | { kind: 'risk_share'; riskShareId: string };

type ComposeLoop = { target: LoopTarget; label: string };

const NO_SELECTION = '_none';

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

function toLocalDateString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${toLocalDateString(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatEventDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return formatShortDate(d);
}

function isTemplateKey(value: string): value is TemplateKey {
  return (TEMPLATE_KEYS as readonly string[]).includes(value);
}

function audienceFor(s: StakeholderRow | null | undefined): AudienceContext | null {
  if (!s) return null;
  return { role_label: s.role_label, concerns: s.concerns, purpose: s.purpose };
}

function obligationTarget(ob: CommunicationObligation): LoopTarget {
  if (ob.kind === 'cadence') {
    if (!ob.scheduleItemId) throw new Error('Cadence obligation is missing its schedule item.');
    return { kind: 'cadence', scheduleItemId: ob.scheduleItemId };
  }
  if (ob.kind === 'disruption_notice') {
    if (!ob.disruptionWindowId) throw new Error('Disruption obligation is missing its window.');
    return { kind: 'disruption_notice', disruptionWindowId: ob.disruptionWindowId };
  }
  if (!ob.riskShareId) throw new Error('Risk share obligation is missing its share row.');
  return { kind: 'risk_share', riskShareId: ob.riskShareId };
}

const STATUS_LABELS: Record<ObligationStatus, string> = {
  overdue: 'Overdue',
  due: 'Due today',
  upcoming: 'This week',
};

const SHARE_LEVEL_LABELS: Record<RiskShareRow['share_level'], string> = {
  heads_up: 'Heads-up',
  ask_guidance: 'Ask for guidance',
};

function normalizePlanRow(row: {
  id: string;
  project_run_id: string;
  enabled: boolean;
  communication_mode?: string | null;
}): PlanRow {
  return {
    id: row.id,
    project_run_id: row.project_run_id,
    enabled: row.enabled,
    communication_mode: row.communication_mode === 'automated' ? 'automated' : 'reminders',
  };
}

function normalizeStakeholder(row: StakeholderRow & { purpose?: string | null }): StakeholderRow {
  return {
    ...row,
    purpose: row.purpose === 'ask_guidance' ? 'ask_guidance' : 'keep_informed',
  };
}

function normalizeRiskShare(row: {
  id: string;
  plan_id: string;
  risk_id: string;
  stakeholder_id: string;
  share_level: string;
  shared_at: string | null;
  created_at: string;
}): RiskShareRow {
  return {
    id: row.id,
    plan_id: row.plan_id,
    risk_id: row.risk_id,
    stakeholder_id: row.stakeholder_id,
    share_level: row.share_level === 'ask_guidance' ? 'ask_guidance' : 'heads_up',
    shared_at: row.shared_at,
    created_at: row.created_at,
  };
}

function SectionCard({
  index,
  title,
  subtitle,
  open,
  onOpenChange,
  badge,
  children,
}: {
  index: number;
  title: string;
  subtitle: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="border-border/70 shadow-sm">
      <Collapsible open={open} onOpenChange={onOpenChange}>
        <CardContent className="space-y-4 p-4">
          <CollapsibleTrigger asChild>
            <button type="button" className="flex w-full items-center justify-between gap-3 text-left">
              <div className="flex items-center gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {index}
                </div>
                <div>
                  <h3 className="text-sm font-semibold">{title}</h3>
                  <p className="text-xs text-muted-foreground">{subtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {badge}
                {open ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )}
              </div>
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="space-y-4 pt-1">{children}</div>
          </CollapsibleContent>
        </CardContent>
      </Collapsible>
    </Card>
  );
}

function SubCollapsible({
  title,
  open,
  onOpenChange,
  badge,
  children,
}: {
  title: string;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={onOpenChange} className="rounded-lg border border-border/70">
      <CollapsibleTrigger asChild>
        <button type="button" className="flex w-full items-center justify-between gap-3 p-3 text-left">
          <span className="text-sm font-semibold">{title}</span>
          <span className="flex items-center gap-2">
            {badge}
            {open ? (
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            )}
          </span>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-3 border-t border-border/70 p-3">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export interface CommunicationPlanWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** When opened from Planning Studio, quiet inactive section pills. */
  fromPlanningWizard?: boolean;
  /** Called on Save and Close only, so Cancel never completes the planning tool. */
  onPlanningToolSaved?: () => void;
}

export function CommunicationPlanWindow({
  open,
  onOpenChange,
  fromPlanningWizard: _fromPlanningWizard = false,
  onPlanningToolSaved,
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
  const [riskShares, setRiskShares] = useState<RiskShareRow[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [runRisks, setRunRisks] = useState<RunRiskRow[]>([]);
  /** Null until loaded, so an update is never drafted without the real budget. */
  const [budgetLines, setBudgetLines] = useState<RunBudgetLine[] | null>(null);

  const [openSection, setOpenSection] = useState<CommunicationPlanSectionKey | null>('this_week');
  const [advancedSub, setAdvancedSub] = useState<AdvancedSubKey>('');
  const [sentOpen, setSentOpen] = useState(false);
  const tabBodyPad = PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME;

  const [composeTemplate, setComposeTemplate] = useState<TemplateKey>('weekly_summary');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeStakeholderId, setComposeStakeholderId] = useState<string>('');
  const [composeDirty, setComposeDirty] = useState(false);
  const [composeLoop, setComposeLoop] = useState<ComposeLoop | null>(null);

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
  const [dwEventId, setDwEventId] = useState<string>(NO_SELECTION);
  const [dwStart, setDwStart] = useState('');
  const [dwEnd, setDwEnd] = useState('');
  const [dwNotes, setDwNotes] = useState('');
  const [linkRiskWindowId, setLinkRiskWindowId] = useState<string | null>(null);

  const [rsRiskId, setRsRiskId] = useState<string>(NO_SELECTION);
  const [rsStakeholderIds, setRsStakeholderIds] = useState<string[] | null>(null);
  const [rsLevel, setRsLevel] = useState<RiskShareRow['share_level']>('heads_up');

  const openRisks = useMemo(() => runRisks.filter((r) => r.status !== 'closed'), [runRisks]);

  const refreshRunRisks = useCallback(async (): Promise<RunRiskRow[]> => {
    if (!runId) {
      setRunRisks([]);
      return [];
    }
    const { data, error } = await supabase
      .from('project_run_risks')
      .select('id, risk_title, status, risk_dimension, risk_description, impact')
      .eq('project_run_id', runId);
    if (error) throw error;
    const rows = (data ?? []) as RunRiskRow[];
    setRunRisks(rows);
    return rows;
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

  const riskSharesView = useMemo<RiskShareRow[]>(
    () =>
      riskShares.map((s) => ({
        ...s,
        risk_title: runRisks.find((r) => r.id === s.risk_id)?.risk_title ?? null,
      })),
    [riskShares, runRisks],
  );

  const obligations = useMemo(
    () =>
      buildCommunicationObligations({
        scheduleItems,
        disruptionWindows,
        riskShares: riskSharesView,
        stakeholders,
      }),
    [scheduleItems, disruptionWindows, riskSharesView, stakeholders],
  );

  const nextScheduledUpdate = useMemo(() => {
    let next: { date: Date; name: string | null } | null = null;
    for (const item of scheduleItems) {
      if (!item.next_due_at) continue;
      const date = new Date(item.next_due_at);
      if (next && next.date <= date) continue;
      const person = stakeholders.find((s) => s.id === item.stakeholder_id);
      next = { date, name: person ? person.display_name : null };
    }
    return next;
  }, [scheduleItems, stakeholders]);

  const upcomingEvents = useMemo(
    () => (currentProjectRun ? upcomingScheduleBlocksFromRun(currentProjectRun, 500) : []),
    [currentProjectRun],
  );

  const suggestedEvents = useMemo(() => {
    const limit = toLocalDateString(addDays(new Date(), 14));
    return upcomingEvents.filter(
      (e) => e.date <= limit && !disruptionWindows.some((w) => w.schedule_event_id === e.id),
    );
  }, [upcomingEvents, disruptionWindows]);

  const scheduleEventLabel = useCallback(
    (eventId: string | null): string | null => {
      if (!eventId) return null;
      const ev = currentProjectRun?.schedule_events?.events?.find((e) => e.id === eventId);
      if (!ev) return 'Linked event is no longer on the schedule';
      const notes = ev.notes?.trim();
      return notes ? `${formatEventDate(ev.date)}: ${notes}` : formatEventDate(ev.date);
    },
    [currentProjectRun?.schedule_events],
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

  const loadAll = useCallback(
    async (silent = false) => {
      const clearAll = () => {
        setPlan(null);
        setStakeholders([]);
        setScheduleItems([]);
        setTriggers([]);
        setDisruptionWindows([]);
        setRiskShares([]);
        setLog([]);
      };

      if (!runId) {
        clearAll();
        setRunRisks([]);
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        await refreshRunRisks();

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
              clearAll();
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
          clearAll();
          return;
        }

        setPlan(normalizePlanRow(planRow));

        const pid = planRow.id;

        const [stRes, schRes, trRes, dwRes, rsRes, logRes] = await Promise.all([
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
            .select(
              'id, plan_id, disruption_type, window_start, window_end, notes, linked_risk_id, schedule_event_id, notified_at',
            )
            .eq('plan_id', pid)
            .order('window_start', { ascending: true }),
          supabase
            .from('communication_risk_shares')
            .select('id, plan_id, risk_id, stakeholder_id, share_level, shared_at, created_at')
            .eq('plan_id', pid)
            .order('created_at', { ascending: true }),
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
        if (rsRes.error) throw rsRes.error;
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
        setRiskShares((rsRes.data ?? []).map(normalizeRiskShare));
        setLog((logRes.data ?? []) as LogRow[]);
      } catch (e) {
        console.error(e);
        toast.error('Could not load communication plan.');
      } finally {
        setLoading(false);
      }
    },
    [
      runId,
      refreshRunRisks,
      ensureTriggerRows,
      currentProjectRun?.customization_decisions,
      user?.id,
      logCommunicationChange,
    ],
  );

  useEffect(() => {
    if (open) void loadAll();
  }, [open, loadAll]);

  useEffect(() => {
    if (!open) return;
    const onSchedulerUpdated = () => {
      void loadAll(true);
    };
    window.addEventListener('project-scheduler-updated', onSchedulerUpdated);
    return () => window.removeEventListener('project-scheduler-updated', onSchedulerUpdated);
  }, [open, loadAll]);

  const buildCtx = useCallback(
    (selectedRisks?: SelectedRiskSnippet[]) => {
      if (!currentProjectRun || !budgetLines) return null;
      return buildDraftContextFromRun(
        currentProjectRun,
        budgetLines,
        openRisks.map((r) => ({ risk_title: r.risk_title })),
        { selectedRisks },
      );
    },
    [currentProjectRun, budgetLines, openRisks],
  );

  const snippetsForShare = (shareId: string): SelectedRiskSnippet[] | undefined => {
    const share = riskShares.find((s) => s.id === shareId);
    if (!share) return undefined;
    const risk = runRisks.find((r) => r.id === share.risk_id);
    if (!risk) return undefined;
    return [
      {
        id: risk.id,
        risk_title: risk.risk_title,
        impact: risk.impact?.trim() ? risk.impact : risk.risk_description,
      },
    ];
  };

  const makeDraft = (
    template: TemplateKey,
    stakeholder: StakeholderRow | null | undefined,
    loop: LoopTarget | null,
  ): { subject: string; body: string } | null => {
    const selectedRisks = loop?.kind === 'risk_share' ? snippetsForShare(loop.riskShareId) : undefined;
    const ctx = buildCtx(selectedRisks);
    if (!ctx) return null;
    const audience = audienceFor(stakeholder);
    if (loop?.kind === 'disruption_notice' && template === 'heads_up') {
      const w = disruptionWindows.find((x) => x.id === loop.disruptionWindowId);
      if (w) return buildDisruptionDraft(w.disruption_type, ctx, w, audience);
    }
    return buildUpdateDraft(template, ctx, audience);
  };

  const selectedComposeStakeholder = () =>
    composeStakeholderId && composeStakeholderId !== NO_SELECTION
      ? stakeholders.find((s) => s.id === composeStakeholderId)
      : undefined;

  useEffect(() => {
    if (!open || !runId) return;
    let cancelled = false;
    void loadRunBudgetLines(runId)
      .then((lines) => {
        if (!cancelled) setBudgetLines(lines);
      })
      .catch((error) => {
        console.error('Communication plan budget load failed:', error);
        if (!cancelled) toast.error('Could not load your budget, so updates cannot be drafted yet.');
      });
    return () => {
      cancelled = true;
      setBudgetLines(null);
    };
  }, [open, runId]);

  useEffect(() => {
    if (composeDirty) return;
    const draft = makeDraft(composeTemplate, selectedComposeStakeholder(), composeLoop?.target ?? null);
    if (!draft) return;
    setComposeSubject(draft.subject);
    setComposeBody(draft.body);
    // makeDraft closes over current state. An unedited draft follows the project; an edited one is left alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentProjectRun, budgetLines, openRisks, composeTemplate, composeStakeholderId, composeLoop, composeDirty]);

  const onComposeTemplateChange = (next: TemplateKey) => {
    setComposeTemplate(next);
    const draft = makeDraft(next, selectedComposeStakeholder(), composeLoop?.target ?? null);
    if (!draft) return;
    setComposeSubject(draft.subject);
    setComposeBody(draft.body);
    setComposeDirty(false);
  };

  const onComposeStakeholderChange = (id: string) => {
    setComposeStakeholderId(id);
    if (composeDirty) return;
    const stakeholder = id !== NO_SELECTION ? stakeholders.find((s) => s.id === id) : undefined;
    const draft = makeDraft(composeTemplate, stakeholder, composeLoop?.target ?? null);
    if (!draft) return;
    setComposeSubject(draft.subject);
    setComposeBody(draft.body);
  };

  const openCompose = (args: {
    template: TemplateKey;
    stakeholderId: string | null;
    loop: ComposeLoop | null;
  }) => {
    const stakeholder = args.stakeholderId
      ? stakeholders.find((s) => s.id === args.stakeholderId)
      : undefined;
    const draft = makeDraft(args.template, stakeholder, args.loop?.target ?? null);
    setComposeTemplate(args.template);
    setComposeStakeholderId(args.stakeholderId ?? NO_SELECTION);
    setComposeLoop(args.loop);
    setComposeDirty(false);
    if (draft) {
      setComposeSubject(draft.subject);
      setComposeBody(draft.body);
    }
    setOpenSection('share');
  };

  const startDraft = (target: LoopTarget) => {
    if (target.kind === 'cadence') {
      const item = scheduleItems.find((s) => s.id === target.scheduleItemId);
      if (!item) {
        toast.error('That reminder is no longer on the schedule.');
        return;
      }
      if (!isTemplateKey(item.template_key)) {
        toast.error('That reminder uses a template that no longer exists.');
        return;
      }
      const name = item.stakeholder_id
        ? stakeholders.find((s) => s.id === item.stakeholder_id)?.display_name
        : null;
      openCompose({
        template: item.template_key,
        stakeholderId: item.stakeholder_id,
        loop: { target, label: name ? `Update ${name}` : 'Progress update' },
      });
      return;
    }
    if (target.kind === 'disruption_notice') {
      const w = disruptionWindows.find((x) => x.id === target.disruptionWindowId);
      if (!w) {
        toast.error('That disruption window no longer exists.');
        return;
      }
      const recipient = suggestDisruptionRecipients(stakeholders)[0];
      openCompose({
        template: 'heads_up',
        stakeholderId: recipient?.id ?? null,
        loop: { target, label: `Warn about ${DISRUPTION_LABELS[w.disruption_type].toLowerCase()}` },
      });
      return;
    }
    const share = riskShares.find((s) => s.id === target.riskShareId);
    if (!share) {
      toast.error('That risk share no longer exists.');
      return;
    }
    const risk = runRisks.find((r) => r.id === share.risk_id);
    const person = stakeholders.find((s) => s.id === share.stakeholder_id);
    openCompose({
      template: share.share_level === 'ask_guidance' ? 'ask_guidance' : 'risk_active',
      stakeholderId: share.stakeholder_id,
      loop: {
        target,
        label: `${share.share_level === 'ask_guidance' ? 'Ask' : 'Tell'} ${person?.display_name ?? 'someone'} about ${risk?.risk_title ?? 'a risk'}`,
      },
    });
  };

  /** Writes the follow-up state for a delivered or confirmed communication. */
  const closeLoop = async (target: LoopTarget, at: Date): Promise<boolean> => {
    try {
      if (target.kind === 'cadence') {
        const item = scheduleItems.find((s) => s.id === target.scheduleItemId);
        if (!item) throw new Error('Schedule item not found.');
        const next = advanceDueAt(at, item.cadence);
        const { error } = await supabase
          .from('communication_schedule_items')
          .update({
            last_sent_at: at.toISOString(),
            next_due_at: next ? next.toISOString() : null,
          })
          .eq('id', item.id);
        if (error) throw error;
      } else if (target.kind === 'disruption_notice') {
        const { error } = await supabase
          .from('communication_disruption_windows')
          .update({ notified_at: at.toISOString() })
          .eq('id', target.disruptionWindowId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('communication_risk_shares')
          .update({ shared_at: at.toISOString() })
          .eq('id', target.riskShareId);
        if (error) throw error;
      }
      await logCommunicationChange('Communication marked shared.', {
        action: 'loop_close',
        kind: target.kind,
      });
      return true;
    } catch (e) {
      console.error(e);
      toast.error('Sent, but the reminder could not be updated.');
      return false;
    }
  };

  const markShared = async (ob: CommunicationObligation) => {
    const target = obligationTarget(ob);
    const ok = await closeLoop(target, new Date());
    if (ok) toast.success('Marked as shared.');
    await loadAll(true);
  };

  const finishComposeDelivery = async () => {
    if (composeLoop) {
      await closeLoop(composeLoop.target, new Date());
      setComposeLoop(null);
    }
    await loadAll(true);
    setSentOpen(true);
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
      await loadAll(true);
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
    await loadAll(true);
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

  const applyEventToDisruptionForm = (eventId: string) => {
    setDwEventId(eventId);
    if (eventId === NO_SELECTION) return;
    const ev = upcomingEvents.find((e) => e.id === eventId);
    if (!ev) return;
    setDwStart(`${ev.date}T00:00`);
    setDwEnd(`${ev.date}T23:59`);
  };

  const openDisruptionForm = (type: DisruptionType, eventId?: string) => {
    setDisruptionFormType(type);
    setDwNotes('');
    if (eventId) {
      setDwEventId(eventId);
      const ev = upcomingEvents.find((e) => e.id === eventId);
      if (ev) {
        setDwStart(`${ev.date}T00:00`);
        setDwEnd(`${ev.date}T23:59`);
        return;
      }
    }
    setDwEventId(NO_SELECTION);
    const start = new Date();
    start.setMinutes(0, 0, 0);
    setDwStart(toLocalDateTimeInput(start));
    setDwEnd(toLocalDateTimeInput(addDays(start, 1)));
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
        schedule_event_id: dwEventId === NO_SELECTION ? null : dwEventId,
      });
      if (error) throw error;
      await logCommunicationChange('Disruption window added.', {
        action: 'disruption_window_insert',
        disruption_type: disruptionFormType,
        schedule_event_id: dwEventId === NO_SELECTION ? null : dwEventId,
      });
      setDisruptionFormType(null);
      await loadAll(true);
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
    await loadAll(true);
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
      await loadAll(true);
    } catch (e) {
      console.error(e);
      toast.error('Could not create risk for this disruption.');
    }
  };

  const linkRiskToDisruption = async (windowId: string, riskId: string) => {
    const { error } = await supabase
      .from('communication_disruption_windows')
      .update({ linked_risk_id: riskId === NO_SELECTION ? null : riskId })
      .eq('id', windowId);
    if (error) {
      toast.error('Could not link risk.');
      return;
    }
    setLinkRiskWindowId(null);
    await logCommunicationChange('Disruption risk link updated.', {
      action: 'disruption_link_risk',
      risk_id: riskId === NO_SELECTION ? null : riskId,
    });
    await loadAll(true);
  };

  const defaultRiskShareStakeholderIds = useMemo(
    () =>
      stakeholders
        .filter(
          (s) =>
            s.role_label !== 'neighbor' &&
            (s.purpose === 'ask_guidance' || s.role_label === 'spouse_or_partner'),
        )
        .map((s) => s.id),
    [stakeholders],
  );
  const effectiveRsStakeholderIds = rsStakeholderIds ?? defaultRiskShareStakeholderIds;

  const addRiskShares = async () => {
    if (!plan) return;
    if (rsRiskId === NO_SELECTION) {
      toast.error('Choose a risk to communicate.');
      return;
    }
    const pending = new Set(
      riskShares.filter((s) => s.risk_id === rsRiskId && !s.shared_at).map((s) => s.stakeholder_id),
    );
    const ids = effectiveRsStakeholderIds.filter((id) => !pending.has(id));
    if (ids.length === 0) {
      toast.error('Choose at least one person who has not already been queued for this risk.');
      return;
    }
    try {
      const { error } = await supabase.from('communication_risk_shares').insert(
        ids.map((stakeholder_id) => ({
          plan_id: plan.id,
          risk_id: rsRiskId,
          stakeholder_id,
          share_level: rsLevel,
        })),
      );
      if (error) throw error;
      await logCommunicationChange('Risk queued to share.', {
        action: 'risk_share_insert',
        risk_id: rsRiskId,
        share_level: rsLevel,
        count: ids.length,
      });
      setRsRiskId(NO_SELECTION);
      setRsStakeholderIds(null);
      await loadAll(true);
    } catch (e) {
      console.error(e);
      toast.error('Could not queue this risk.');
    }
  };

  const deleteRiskShare = async (id: string) => {
    const { error } = await supabase.from('communication_risk_shares').delete().eq('id', id);
    if (error) {
      toast.error('Could not remove this risk share.');
      return;
    }
    await logCommunicationChange('Risk share removed.', { action: 'risk_share_delete' });
    await loadAll(true);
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

      const { error: delErr } = await supabase
        .from('communication_schedule_items')
        .delete()
        .eq('plan_id', plan.id);
      if (delErr) throw delErr;

      const { error: insErr } = await supabase.from('communication_schedule_items').insert(rows);
      if (insErr) throw insErr;
      await logCommunicationChange('Communication schedule generated.', {
        action: 'schedule_generate',
        count: rows.length,
      });
      await loadAll(true);
      setAdvancedSub('cadence');
    } catch (e) {
      console.error(e);
      toast.error('Could not generate schedule.');
    }
  };

  const logOutboundCopy = async (stakeholderId: string | null, templateKey: string): Promise<boolean> => {
    if (!plan || !runId || !user?.id) return false;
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
      return false;
    }
    return true;
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(`${composeSubject}\n\n${composeBody}`);
    } catch {
      toast.error('Clipboard not available.');
      return;
    }
    const sid =
      composeStakeholderId && composeStakeholderId !== NO_SELECTION ? composeStakeholderId : null;
    await logOutboundCopy(sid, composeTemplate);
    toast.success('Copied.');
    await finishComposeDelivery();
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
    if (!plan || !runId || !composeStakeholderId || composeStakeholderId === NO_SELECTION) {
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
    await finishComposeDelivery();
  };

  const draftForTrigger = (tt: TriggerType) => {
    openCompose({
      template: templateKeyForTrigger(tt),
      stakeholderId: null,
      loop: null,
    });
  };

  const openScheduler = () => window.dispatchEvent(new CustomEvent('openProjectScheduler'));
  const openRiskManagement = () =>
    window.dispatchEvent(new CustomEvent('open-app', { detail: { actionKey: 'risk-management' } }));

  const now = new Date();

  const stakeholderName = (id: string | null) => {
    if (!id) return '-';
    return stakeholders.find((s) => s.id === id)?.display_name ?? '-';
  };

  const setOpenSectionStable = useCallback((next: string) => {
    setOpenSection(next as CommunicationPlanSectionKey);
  }, []);

  const anyTriggerEnabled = triggers.some((t) => t.enabled);
  const actionableNowCount = obligations.filter((o) => o.status !== 'upcoming').length;

  useSteppedAutoAdvance({
    enabled: open && !loading,
    activeStep: openSection,
    setActiveStep: setOpenSectionStable,
    steps: [
      {
        key: 'this_week',
        isComplete: Boolean(plan?.enabled) && actionableNowCount === 0,
        next: 'people',
      },
      { key: 'people', isComplete: informedStakeholders.length > 0, next: 'share' },
    ],
  });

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

  const renderQuickAdds = (presets: QuickAddPreset[]) => (
    <div className="flex flex-wrap gap-2">
      {presets.map((preset) => {
        const freqLabel =
          FREQUENCY_OPTIONS.find((f) => f.value === preset.preferred_frequency)?.label ??
          preset.preferred_frequency;
        const uniqueTaken = isQuickAddUniqueRole(preset.role_label) && hasQuickAddRole(preset);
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
            <span className="ml-1.5 font-normal text-muted-foreground">{freqLabel}</span>
          </Button>
        );
      })}
    </div>
  );

  const renderObligation = (ob: CommunicationObligation) => {
    const recipientNames =
      ob.kind === 'disruption_notice'
        ? suggestDisruptionRecipients(stakeholders)
            .map((s) => s.display_name)
            .join(', ')
        : '';
    const eventLabel = ob.kind === 'disruption_notice' ? scheduleEventLabel(ob.scheduleEventId) : null;
    return (
      <Card key={ob.id} className="border-border/70 bg-background">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-medium">{ob.title}</div>
              <div className="text-xs text-muted-foreground">
                {ob.kind === 'disruption_notice'
                  ? `Notice goes out ${DISRUPTION_LEAD_DAYS} days ahead, by ${formatShortDate(ob.dueAt)}`
                  : ob.kind === 'cadence'
                    ? `Due ${formatShortDate(ob.dueAt)}`
                    : `Queued ${formatShortDate(ob.dueAt)}`}
              </div>
              {recipientNames ? (
                <div className="text-xs text-muted-foreground">Suggested: {recipientNames}</div>
              ) : null}
              {eventLabel ? (
                <div className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground">
                  <CalendarDays className="h-3.5 w-3.5" />
                  {eventLabel}
                </div>
              ) : null}
            </div>
            <Badge variant={ob.status === 'overdue' ? 'destructive' : ob.status === 'due' ? 'default' : 'secondary'}>
              {STATUS_LABELS[ob.status]}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                try {
                  startDraft(obligationTarget(ob));
                } catch (e) {
                  console.error(e);
                  toast.error('Could not open this draft.');
                }
              }}
            >
              <Mail className="mr-1.5 h-4 w-4" />
              Draft
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void markShared(ob).catch((e) => {
                  console.error(e);
                  toast.error('Could not mark this as shared.');
                });
              }}
            >
              <Check className="mr-1.5 h-4 w-4" />
              Mark shared
            </Button>
            {ob.kind === 'disruption_notice' ? (
              <Button size="sm" variant="outline" onClick={openScheduler}>
                <CalendarDays className="mr-1.5 h-4 w-4" />
                Open Schedule
              </Button>
            ) : null}
            {ob.kind === 'risk_share' ? (
              <Button size="sm" variant="outline" onClick={openRiskManagement}>
                <ShieldAlert className="mr-1.5 h-4 w-4" />
                Open Risk
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    );
  };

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
                onSaveAndClose={() => {
                  onPlanningToolSaved?.();
                  onOpenChange(false);
                }}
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

  const composeStakeholder = selectedComposeStakeholder();
  const suggestedDisruptionRecipients =
    composeLoop?.target.kind === 'disruption_notice' ? suggestDisruptionRecipients(stakeholders) : [];

  const sectionOpenChange = (key: CommunicationPlanSectionKey) => (next: boolean) =>
    setOpenSection(next ? key : null);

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
                {getPlanningToolById('communication_plan').purpose}
              </p>
            </div>
            <PlanningToolWindowHeaderActions
              onCancel={() => onOpenChange(false)}
              onSaveAndClose={() => {
                onPlanningToolSaved?.();
                onOpenChange(false);
              }}
            />
          </DialogHeader>

          <div className="px-4 pt-3 md:px-6">
            <PlanningToolKeyTakeawayBanner
              takeaway={getPlanningToolById('communication_plan').keyTakeaway}
            />
          </div>

          <PlanningToolContextBanner projectRun={currentProjectRun} />

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {loading ? (
              <div className={tabBodyPad}>
                <p className="text-sm text-muted-foreground">Loading...</p>
              </div>
            ) : (
              <ScrollArea className="min-h-0 flex-1">
                <div className={cn(tabBodyPad, 'space-y-4 pt-3 md:pt-4')}>
                  <SectionCard
                    index={1}
                    title="This week"
                    subtitle="Others are expecting updates - and can help when you ask."
                    open={openSection === 'this_week'}
                    onOpenChange={sectionOpenChange('this_week')}
                    badge={
                      plan?.enabled && obligations.length > 0 ? (
                        <Badge variant={actionableNowCount > 0 ? 'destructive' : 'secondary'}>
                          {obligations.length}
                        </Badge>
                      ) : null
                    }
                  >
                    {!plan?.enabled ? (
                      <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                    ) : obligations.length === 0 ? (
                      stakeholders.length === 0 ? (
                        <div className="space-y-2">
                          <p className="text-sm text-muted-foreground">
                            No people are receiving updates for this project.
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openNewStakeholder('keep_informed')}
                          >
                            Add person
                          </Button>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">
                          No updates are due this week.
                          {nextScheduledUpdate
                            ? ` Next: ${
                                nextScheduledUpdate.name ? `${nextScheduledUpdate.name}, ` : ''
                              }${formatShortDate(nextScheduledUpdate.date)}.`
                            : ''}
                        </p>
                      )
                    ) : (
                      <div className="space-y-3">{obligations.map(renderObligation)}</div>
                    )}
                  </SectionCard>

                  <SectionCard
                    index={2}
                    title="People"
                    subtitle="Who gets updates and who you ask for help."
                    open={openSection === 'people'}
                    onOpenChange={sectionOpenChange('people')}
                    badge={
                      plan?.enabled && stakeholders.length > 0 ? (
                        <Badge variant="secondary">{stakeholders.length}</Badge>
                      ) : null
                    }
                  >
                    {!plan?.enabled ? (
                      <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="inline-flex gap-1 rounded-md border border-border/70 p-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={plan.communication_mode === 'reminders' ? 'default' : 'ghost'}
                              className="h-7"
                              onClick={() => void setCommunicationMode('reminders')}
                            >
                              Reminders
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={plan.communication_mode === 'automated' ? 'default' : 'ghost'}
                              className="h-7"
                              onClick={() => void setCommunicationMode('automated')}
                            >
                              Automated
                            </Button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Automated adds recurring cadences and progress triggers under Advanced.
                          </p>
                        </div>

                        <div className="space-y-3">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="space-y-2">
                              <h4 className="text-sm font-semibold">Keep informed</h4>
                              <p className="text-xs text-muted-foreground">
                                One-way updates for neighbors, tenants, and status recipients.
                              </p>
                              {renderQuickAdds(QUICK_ADD_INFORMED_PRESETS)}
                            </div>
                            <Button size="sm" className="shrink-0 self-start" onClick={() => openNewStakeholder('keep_informed')}>
                              <Plus className="mr-1 h-4 w-4" />
                              Add person
                            </Button>
                          </div>
                          {renderStakeholderList(informedStakeholders)}
                        </div>

                        <div className="space-y-3 border-t border-border/70 pt-4">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="space-y-2">
                              <h4 className="text-sm font-semibold">Ask for guidance</h4>
                              <p className="text-xs text-muted-foreground">
                                People who review progress and advise, not one-way FYIs.
                              </p>
                              {renderQuickAdds(QUICK_ADD_GUIDANCE_PRESETS)}
                            </div>
                            <Button size="sm" className="shrink-0 self-start" onClick={() => openNewStakeholder('ask_guidance')}>
                              <Plus className="mr-1 h-4 w-4" />
                              Add advisor
                            </Button>
                          </div>
                          {renderStakeholderList(guidanceStakeholders)}
                        </div>
                      </>
                    )}
                  </SectionCard>

                  <SectionCard
                    index={3}
                    title="Share"
                    subtitle="Draft once, then email or copy anywhere."
                    open={openSection === 'share'}
                    onOpenChange={sectionOpenChange('share')}
                  >
                    {!plan?.enabled ? (
                      <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                    ) : (
                      <>
                        {composeLoop ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 p-3">
                            <p className="text-sm">
                              Sending or copying closes out: <span className="font-medium">{composeLoop.label}</span>
                            </p>
                            <Button size="sm" variant="ghost" onClick={() => setComposeLoop(null)}>
                              Unlink
                            </Button>
                          </div>
                        ) : null}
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
                            <Select
                              value={composeStakeholderId || NO_SELECTION}
                              onValueChange={onComposeStakeholderChange}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Choose recipient" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NO_SELECTION}>-</SelectItem>
                                {stakeholders.map((s) => (
                                  <SelectItem key={s.id} value={s.id}>
                                    {s.display_name}
                                    {s.purpose === 'ask_guidance' ? ' (guidance)' : ''}
                                    {s.delivery_method === 'email' ? ` (${s.email})` : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {suggestedDisruptionRecipients.length > 1 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {suggestedDisruptionRecipients.map((s) => (
                                  <Button
                                    key={s.id}
                                    type="button"
                                    size="sm"
                                    variant={composeStakeholderId === s.id ? 'default' : 'outline'}
                                    className="h-7"
                                    onClick={() => onComposeStakeholderChange(s.id)}
                                  >
                                    {s.display_name}
                                  </Button>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label>Subject</Label>
                          <Input
                            value={composeSubject}
                            onChange={(e) => {
                              setComposeSubject(e.target.value);
                              setComposeDirty(true);
                            }}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label>Message</Label>
                          <Textarea
                            className="min-h-[220px] font-sans text-sm"
                            value={composeBody}
                            onChange={(e) => {
                              setComposeBody(e.target.value);
                              setComposeDirty(true);
                            }}
                          />
                          <p className="text-xs text-muted-foreground">
                            Filled from your tasks, schedule, budget, and risks
                            {composeStakeholder ? `, tuned to ${composeStakeholder.display_name}` : ''}. Edit before sending.
                          </p>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-3">
                          <Button
                            onClick={() => void sendEmail()}
                            className={PLANNING_TOOL_PRIMARY_CTA_CLASSNAME}
                            disabled={
                              !composeStakeholderId ||
                              composeStakeholderId === NO_SELECTION ||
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

                        <SubCollapsible
                          title="Sent & copied"
                          open={sentOpen}
                          onOpenChange={setSentOpen}
                          badge={log.length > 0 ? <Badge variant="secondary">{log.length}</Badge> : null}
                        >
                          {log.length === 0 ? (
                            <p className="text-sm text-muted-foreground">Nothing sent or copied yet for this run.</p>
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
                        </SubCollapsible>
                      </>
                    )}
                  </SectionCard>

                  <SectionCard
                    index={4}
                    title="Advanced"
                    subtitle="Cadence, disruptions, and risk shares"
                    open={openSection === 'advanced'}
                    onOpenChange={sectionOpenChange('advanced')}
                  >
                    {!plan?.enabled ? (
                      <p className="text-sm text-muted-foreground">{PLAN_DISABLED_HINT}</p>
                    ) : (
                      <div className="space-y-3">
                        <SubCollapsible
                          title="Recurring cadence"
                          open={advancedSub === 'cadence'}
                          onOpenChange={(next) => setAdvancedSub(next ? 'cadence' : '')}
                          badge={scheduleItems.length > 0 ? <Badge variant="secondary">{scheduleItems.length}</Badge> : null}
                        >
                          {!isAutomatedMode ? (
                            <p className="text-sm text-muted-foreground">{AUTOMATION_OFF_HINT}</p>
                          ) : (
                            <>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                                  <Clock className="h-4 w-4" />
                                  Built from each person&apos;s weekly, biweekly, or monthly frequency.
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
                                <div className="space-y-2">
                                  {scheduleItems.map((item) => {
                                    const isDue = item.next_due_at ? new Date(item.next_due_at) <= now : false;
                                    return (
                                      <div
                                        key={item.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 p-3"
                                      >
                                        <div className="min-w-0 space-y-0.5">
                                          <div className="flex items-center gap-2 text-sm font-medium">
                                            {stakeholderName(item.stakeholder_id)}
                                            {isDue ? <Badge variant="destructive">Due</Badge> : null}
                                          </div>
                                          <div className="text-xs text-muted-foreground">
                                            {TEMPLATE_LABELS[item.template_key as TemplateKey] ?? item.template_key}
                                            {' - '}
                                            <span className="capitalize">{item.cadence}</span>
                                          </div>
                                          <div className="text-xs">
                                            Next due: {item.next_due_at ? new Date(item.next_due_at).toLocaleString() : '-'}
                                          </div>
                                          <div className="text-xs text-muted-foreground">
                                            Last sent: {item.last_sent_at ? new Date(item.last_sent_at).toLocaleString() : '-'}
                                          </div>
                                        </div>
                                        <div className="flex gap-2">
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => startDraft({ kind: 'cadence', scheduleItemId: item.id })}
                                          >
                                            Draft
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => {
                                              void closeLoop({ kind: 'cadence', scheduleItemId: item.id }, new Date())
                                                .then(() => loadAll(true));
                                            }}
                                          >
                                            Mark shared
                                          </Button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          )}
                        </SubCollapsible>

                        <SubCollapsible
                          title="Living disruptions"
                          open={advancedSub === 'disruptions'}
                          onOpenChange={(next) => setAdvancedSub(next ? 'disruptions' : '')}
                          badge={disruptionWindows.length > 0 ? <Badge variant="secondary">{disruptionWindows.length}</Badge> : null}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-muted-foreground">
                              Warnings go on your list {DISRUPTION_LEAD_DAYS} days before each window starts.
                            </p>
                            <Button size="sm" variant="outline" onClick={openScheduler}>
                              <CalendarDays className="mr-1.5 h-4 w-4" />
                              Open Schedule
                            </Button>
                          </div>

                          {suggestedEvents.length > 0 ? (
                            <div className="space-y-2 rounded-md border border-dashed p-3">
                              <p className="text-xs font-medium text-muted-foreground">
                                Work scheduled in the next 14 days
                              </p>
                              {suggestedEvents.map((ev) => (
                                <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="min-w-0 text-sm">
                                    {formatEventDate(ev.date)}: {ev.label}
                                  </span>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => openDisruptionForm(DISRUPTION_TYPES[0], ev.id)}
                                  >
                                    <Plus className="mr-1 h-4 w-4" />
                                    Add disruption
                                  </Button>
                                </div>
                              ))}
                            </div>
                          ) : null}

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
                                      {windows.map((w) => {
                                        const linkedLabel = scheduleEventLabel(w.schedule_event_id);
                                        return (
                                          <div key={w.id} className="space-y-2 rounded-md border border-border/60 p-3">
                                            <div className="text-sm">
                                              {new Date(w.window_start).toLocaleString()} - {new Date(w.window_end).toLocaleString()}
                                            </div>
                                            {w.notes ? <p className="text-xs text-muted-foreground">{w.notes}</p> : null}
                                            <div className="flex flex-wrap items-center gap-2">
                                              {linkedLabel ? (
                                                <Badge variant="outline" className="gap-1 text-xs">
                                                  <CalendarDays className="h-3 w-3" />
                                                  {linkedLabel}
                                                </Badge>
                                              ) : null}
                                              {w.linked_risk_id ? (
                                                <Badge variant="secondary" className="text-xs">
                                                  Risk linked
                                                </Badge>
                                              ) : null}
                                              {w.notified_at ? (
                                                <Badge variant="secondary" className="text-xs">
                                                  Notified {formatShortDate(new Date(w.notified_at))}
                                                </Badge>
                                              ) : null}
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => startDraft({ kind: 'disruption_notice', disruptionWindowId: w.id })}
                                              >
                                                Draft update
                                              </Button>
                                              {!w.notified_at ? (
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  variant="outline"
                                                  onClick={() => {
                                                    void closeLoop(
                                                      { kind: 'disruption_notice', disruptionWindowId: w.id },
                                                      new Date(),
                                                    ).then(() => loadAll(true));
                                                  }}
                                                >
                                                  Mark shared
                                                </Button>
                                              ) : null}
                                              {w.schedule_event_id ? (
                                                <Button type="button" size="sm" variant="outline" onClick={openScheduler}>
                                                  Open Schedule
                                                </Button>
                                              ) : null}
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
                                                value={w.linked_risk_id ?? NO_SELECTION}
                                                onValueChange={(v) => void linkRiskToDisruption(w.id, v)}
                                              >
                                                <SelectTrigger>
                                                  <SelectValue placeholder="Choose open risk" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                  <SelectItem value={NO_SELECTION}>No linked risk</SelectItem>
                                                  {openRisks.map((r) => (
                                                    <SelectItem key={r.id} value={r.id}>
                                                      {r.risk_title}
                                                    </SelectItem>
                                                  ))}
                                                </SelectContent>
                                              </Select>
                                            ) : null}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </CardContent>
                              </Card>
                            );
                          })}
                        </SubCollapsible>

                        <SubCollapsible
                          title="Risks to communicate"
                          open={advancedSub === 'risk_shares'}
                          onOpenChange={(next) => setAdvancedSub(next ? 'risk_shares' : '')}
                          badge={
                            riskShares.filter((s) => !s.shared_at).length > 0 ? (
                              <Badge variant="secondary">{riskShares.filter((s) => !s.shared_at).length}</Badge>
                            ) : null
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-muted-foreground">
                              Only the risks you queue here are mentioned in outgoing drafts.
                            </p>
                            <Button size="sm" variant="outline" onClick={openRiskManagement}>
                              <ShieldAlert className="mr-1.5 h-4 w-4" />
                              Open Risk
                            </Button>
                          </div>

                          {openRisks.length === 0 ? (
                            <p className="text-sm text-muted-foreground">No open risks on this project.</p>
                          ) : stakeholders.length === 0 ? (
                            <p className="text-sm text-muted-foreground">Add people first to choose who hears about a risk.</p>
                          ) : (
                            <div className="space-y-3 rounded-md border border-border/60 p-3">
                              <div className="grid gap-3 md:grid-cols-2">
                                <div className="space-y-2">
                                  <Label>Risk</Label>
                                  <Select value={rsRiskId} onValueChange={setRsRiskId}>
                                    <SelectTrigger>
                                      <SelectValue placeholder="Choose open risk" />
                                    </SelectTrigger>
                                    <SelectContent className="max-h-72">
                                      <SelectItem value={NO_SELECTION}>-</SelectItem>
                                      {openRisks.map((r) => (
                                        <SelectItem key={r.id} value={r.id}>
                                          {r.risk_title}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                                <div className="space-y-2">
                                  <Label>Share as</Label>
                                  <Select
                                    value={rsLevel}
                                    onValueChange={(v) => setRsLevel(v as RiskShareRow['share_level'])}
                                  >
                                    <SelectTrigger>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="heads_up">{SHARE_LEVEL_LABELS.heads_up}</SelectItem>
                                      <SelectItem value="ask_guidance">{SHARE_LEVEL_LABELS.ask_guidance}</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </div>
                              </div>
                              <div className="space-y-2">
                                <Label>Who</Label>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {stakeholders.map((s) => (
                                    <label key={s.id} className="flex items-center gap-2 text-sm">
                                      <Checkbox
                                        checked={effectiveRsStakeholderIds.includes(s.id)}
                                        onCheckedChange={(chk) => {
                                          setRsStakeholderIds(
                                            chk === true
                                              ? [...new Set([...effectiveRsStakeholderIds, s.id])]
                                              : effectiveRsStakeholderIds.filter((x) => x !== s.id),
                                          );
                                        }}
                                      />
                                      {s.display_name}
                                      <span className="text-xs text-muted-foreground">
                                        {s.purpose === 'ask_guidance' ? 'advisor' : (ROLE_PRESETS.find((r) => r.value === s.role_label)?.label ?? s.role_label)}
                                      </span>
                                    </label>
                                  ))}
                                </div>
                              </div>
                              <Button
                                size="sm"
                                onClick={() => void addRiskShares()}
                                disabled={rsRiskId === NO_SELECTION || effectiveRsStakeholderIds.length === 0}
                              >
                                <Plus className="mr-1 h-4 w-4" />
                                Add to this week
                              </Button>
                            </div>
                          )}

                          {riskSharesView.length > 0 ? (
                            <div className="space-y-2">
                              {riskSharesView.map((s) => (
                                <div
                                  key={s.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 p-3"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="text-sm font-medium">{s.risk_title ?? 'Risk no longer on the register'}</div>
                                    <div className="text-xs text-muted-foreground">
                                      {stakeholderName(s.stakeholder_id)} - {SHARE_LEVEL_LABELS[s.share_level]}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    {s.shared_at ? (
                                      <Badge variant="secondary">Shared {formatShortDate(new Date(s.shared_at))}</Badge>
                                    ) : (
                                      <>
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => startDraft({ kind: 'risk_share', riskShareId: s.id })}
                                        >
                                          Draft
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          onClick={() => {
                                            void closeLoop({ kind: 'risk_share', riskShareId: s.id }, new Date())
                                              .then(() => loadAll(true));
                                          }}
                                        >
                                          Mark shared
                                        </Button>
                                      </>
                                    )}
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-8 w-8 text-destructive"
                                      onClick={() => void deleteRiskShare(s.id)}
                                      aria-label="Remove"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </SubCollapsible>

                        <SubCollapsible
                          title="Progress triggers"
                          open={advancedSub === 'progress_triggers'}
                          onOpenChange={(next) => setAdvancedSub(next ? 'progress_triggers' : '')}
                          badge={anyTriggerEnabled ? <Badge variant="secondary">On</Badge> : null}
                        >
                          {!isAutomatedMode ? (
                            <p className="text-sm text-muted-foreground">{AUTOMATION_OFF_HINT}</p>
                          ) : (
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
                          )}
                        </SubCollapsible>
                      </div>
                    )}
                  </SectionCard>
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
              'fixed left-[50%] top-[50%] z-[61] flex max-h-[92dvh] w-[min(96vw,440px)] translate-x-[-50%] translate-y-[-50%] flex-col rounded-lg border bg-background shadow-lg',
            )}
          >
            <DialogHeader className="shrink-0 px-6 pb-2 pt-6">
              <DialogTitle>
                {editingStakeholder
                  ? 'Edit person'
                  : sfPurpose === 'ask_guidance'
                    ? 'Add advisor'
                    : 'Add person'}
              </DialogTitle>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-2">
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
                    <SelectItem value="off_app">Off-app - I&apos;ll copy into my own app</SelectItem>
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
            <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4">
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
              'fixed left-[50%] top-[50%] z-[61] max-h-[92dvh] w-[min(96vw,440px)] translate-x-[-50%] translate-y-[-50%] overflow-y-auto rounded-lg border bg-background p-6 shadow-lg',
            )}
          >
            <DialogHeader>
              <DialogTitle>
                {disruptionFormType ? `Schedule ${DISRUPTION_LABELS[disruptionFormType].toLowerCase()}` : 'Schedule disruption'}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Type</Label>
                <Select
                  value={disruptionFormType ?? undefined}
                  onValueChange={(v) => setDisruptionFormType(v as DisruptionType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DISRUPTION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {DISRUPTION_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label>Schedule event</Label>
                  <Button type="button" size="sm" variant="ghost" className="h-7" onClick={openScheduler}>
                    Open Schedule
                  </Button>
                </div>
                <Select value={dwEventId} onValueChange={applyEventToDisruptionForm}>
                  <SelectTrigger>
                    <SelectValue placeholder="Pick a scheduled work day" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    <SelectItem value={NO_SELECTION}>Not tied to an event</SelectItem>
                    {upcomingEvents.map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>
                        {formatEventDate(ev.date)}: {ev.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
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
