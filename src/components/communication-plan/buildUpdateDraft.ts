import type { ProjectRun } from '@/interfaces/ProjectRun';
import { finishDateFromScheduleEventsBlob } from '@/utils/estimatedFinishDate';
import { calculateProjectProgress, getWorkflowStepsCount } from '@/utils/progressCalculation';
import { budgetLinesHaveMissingPrices, buildBudgetPerformanceTotals } from '@/utils/projectBudget';
import type { RunBudgetLine } from '@/utils/projectBudgetSync';

export const TEMPLATE_KEYS = [
  'weekly_summary',
  'budget_change',
  'schedule_shift',
  'decision_needed',
  'milestone',
  'heads_up',
  'task_slip',
  'risk_active',
  'budget_overage',
  'ask_guidance',
  'custom',
] as const;

export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export type ScheduleBlockSummary = {
  id: string;
  date: string;
  label: string;
};

export type AudienceContext = {
  role_label?: string | null;
  concerns?: string[];
  purpose?: 'keep_informed' | 'ask_guidance' | string | null;
};

export type SelectedRiskSnippet = {
  id: string;
  risk_title: string;
  impact?: string | null;
};

export interface DraftContext {
  projectDisplayName: string;
  progressPercent: number;
  completedStepCount: number;
  totalStepCount: number;
  startDateLabel: string | null;
  /** Finish of the saved schedule. Null until the project is scheduled. */
  plannedFinishLabel: string | null;
  /** Finish date the homeowner set as the goal. */
  goalFinishLabel: string | null;
  scheduledEventCount: number;
  upcomingWorkBlocks: ScheduleBlockSummary[];
  budgetSummary: string | null;
  overBudget: boolean;
  openRiskCount: number;
  openRiskTitles: string[];
  /** Only risks the user chose to communicate - never the full register dump for outbound. */
  selectedRisks?: SelectedRiskSnippet[];
  stuckSummary?: string | null;
}

function formatDollars(amount: number): string {
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function formatDate(d: Date | undefined | null): string | null {
  if (!d || Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatEventDate(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function upcomingScheduleBlocksFromRun(
  run: ProjectRun,
  limit = 5,
): ScheduleBlockSummary[] {
  const evs = run.schedule_events?.events;
  if (!Array.isArray(evs)) return [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return evs
    .filter((e) => {
      const d = new Date(`${e.date}T12:00:00`);
      return !Number.isNaN(d.getTime()) && d.getTime() >= today.getTime();
    })
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      date: e.date,
      label: (e.notes && e.notes.trim()) || 'Scheduled work',
    }));
}

export function buildStuckSummary(ctx: DraftContext): string | null {
  const bits: string[] = [];
  if (ctx.plannedFinishLabel && ctx.progressPercent < 100) {
    bits.push(
      `Planned finish is ${ctx.plannedFinishLabel} and I'm at about ${ctx.progressPercent}% complete.`,
    );
  }
  if (ctx.selectedRisks?.length) {
    bits.push(
      `Risk on my mind: ${ctx.selectedRisks.map((r) => r.risk_title).join('; ')}.`,
    );
  } else if (ctx.openRiskTitles.length > 0) {
    bits.push(`Open risk I'm watching: ${ctx.openRiskTitles[0]}.`);
  }
  if (ctx.overBudget && ctx.budgetSummary) {
    bits.push(ctx.budgetSummary);
  }
  if (bits.length === 0) return null;
  return bits.join(' ');
}

export function buildDraftContextFromRun(
  run: ProjectRun,
  budgetLines: RunBudgetLine[],
  openRisks: { risk_title: string }[],
  options?: { selectedRisks?: SelectedRiskSnippet[] },
): DraftContext {
  const name =
    run.customProjectName?.trim() ||
    run.name?.trim() ||
    'Project';

  const { total, completed } = getWorkflowStepsCount(run);
  const progress = calculateProjectProgress(run);

  let budgetSummary: string | null = null;
  let overBudget = false;
  if (budgetLines.length > 0) {
    const totals = buildBudgetPerformanceTotals({
      lines: budgetLines,
      actualEntries: run.budget_data?.actualEntries ?? [],
      initialBudget: run.initial_budget,
    });
    const pricesMissing = budgetLinesHaveMissingPrices(budgetLines);
    // Spending can only be called over plan once every line has a price.
    overBudget = !pricesMissing && totals.actual > totals.target;
    budgetSummary = [
      pricesMissing
        ? `Planned so far: ${formatDollars(totals.target)}, with some items still to be priced.`
        : `Planned: ${formatDollars(totals.target)}.`,
      `Spent: ${formatDollars(totals.actual)}.`,
      overBudget ? `That is ${formatDollars(totals.actual - totals.target)} over plan.` : null,
    ]
      .filter(Boolean)
      .join(' ');
  }

  const upcomingWorkBlocks = upcomingScheduleBlocksFromRun(run);
  const evs = run.schedule_events?.events;
  const scheduledEventCount = Array.isArray(evs) ? evs.length : 0;

  const base: DraftContext = {
    projectDisplayName: name,
    progressPercent: progress,
    completedStepCount: completed,
    totalStepCount: total,
    startDateLabel: formatDate(run.startDate),
    plannedFinishLabel: formatDate(finishDateFromScheduleEventsBlob(run.schedule_events)),
    goalFinishLabel: run.initial_timeline
      ? formatDate(new Date(`${run.initial_timeline.slice(0, 10)}T12:00:00`))
      : null,
    scheduledEventCount,
    upcomingWorkBlocks,
    budgetSummary,
    overBudget,
    openRiskCount: openRisks.length,
    openRiskTitles: openRisks.map((r) => r.risk_title).filter(Boolean),
    selectedRisks: options?.selectedRisks,
  };
  return {
    ...base,
    stuckSummary: buildStuckSummary(base),
  };
}

function workBlocksLine(ctx: DraftContext): string | null {
  if (ctx.upcomingWorkBlocks.length === 0) {
    return ctx.scheduledEventCount > 0
      ? `Scheduled work blocks on the calendar: ${ctx.scheduledEventCount}.`
      : null;
  }
  const lines = ctx.upcomingWorkBlocks
    .map((b) => `• ${formatEventDate(b.date)}: ${b.label}`)
    .join('\n');
  return `Coming up on the schedule:\n${lines}`;
}

function audienceLead(audience?: AudienceContext | null): string {
  if (!audience) return 'Hi -';
  if (audience.purpose === 'ask_guidance') return 'Hi -';
  const role = audience.role_label ?? '';
  if (role === 'neighbor' || role === 'tenant') return 'Hi -';
  return 'Hi -';
}

function audienceFocusBlock(audience?: AudienceContext | null, ctx?: DraftContext): string {
  if (!audience?.concerns?.length) return '';
  const concerns = audience.concerns;
  const bits: string[] = [];
  if (concerns.includes('noise_disruption') || concerns.includes('access')) {
    bits.push('Focusing on noise, access, and how the work may affect the space.');
  }
  if (concerns.includes('budget') || concerns.includes('timeline')) {
    bits.push('Focusing on timeline and budget.');
  }
  if (concerns.includes('decisions')) {
    bits.push('Calling out decisions where your input helps.');
  }
  if (audience.purpose === 'ask_guidance' && ctx?.stuckSummary) {
    bits.push(`Where I'm stuck: ${ctx.stuckSummary}`);
  }
  return bits.length ? `${bits.join(' ')}\n\n` : '';
}

function selectedRiskBlock(ctx: DraftContext): string {
  if (ctx.selectedRisks?.length) {
    return ctx.selectedRisks
      .map((r) => {
        const impact = r.impact?.trim();
        return impact ? `• ${r.risk_title}: ${impact}` : `• ${r.risk_title}`;
      })
      .join('\n');
  }
  return '';
}

export function buildUpdateDraft(
  templateKey: TemplateKey,
  ctx: DraftContext,
  audience?: AudienceContext | null,
): { subject: string; body: string } {
  const p = ctx.projectDisplayName;
  const lead = audienceLead(audience);
  const focus = audienceFocusBlock(audience, ctx);
  const progressLine =
    ctx.totalStepCount > 0
      ? `Progress: about ${ctx.progressPercent}% (${ctx.completedStepCount} of ${ctx.totalStepCount} steps completed).`
      : 'Progress: step counts are not available for this project yet.';

  const workBlocks = workBlocksLine(ctx);
  const scheduleLine = [
    ctx.startDateLabel ? `Start: ${ctx.startDateLabel}` : null,
    ctx.plannedFinishLabel
      ? `Planned finish: ${ctx.plannedFinishLabel}`
      : ctx.goalFinishLabel
        ? `Goal finish: ${ctx.goalFinishLabel}`
        : null,
    workBlocks,
  ]
    .filter(Boolean)
    .join('\n');

  const budgetBlock = ctx.budgetSummary ? ctx.budgetSummary : 'The budget is not set yet.';

  const selectedRisks = selectedRiskBlock(ctx);
  const riskBlock = selectedRisks
    ? `Risk to flag:\n${selectedRisks}`
    : audience?.purpose === 'ask_guidance' && ctx.openRiskTitles[0]
      ? `Risk I'm watching: ${ctx.openRiskTitles[0]}.`
      : '';

  const neighborLean =
    audience?.role_label === 'neighbor' ||
    audience?.role_label === 'tenant' ||
    audience?.concerns?.includes('noise_disruption');

  switch (templateKey) {
    case 'weekly_summary':
      return {
        subject: `${p} - weekly update`,
        body: `${lead} quick update on "${p}".

${focus}${progressLine}

${scheduleLine || 'Schedule: dates not set in the app yet.'}

${
  neighborLean
    ? ''
    : `Budget snapshot:\n${budgetBlock}\n\n`
}${riskBlock ? `${riskBlock}\n\n` : ''}Let me know if you want more detail on any area.`,
      };
    case 'budget_change':
      return {
        subject: `${p} - budget update`,
        body: `${lead} sharing a budget update for "${p}".

${focus}${budgetBlock}

${progressLine}

Reply if you want the full breakdown or receipts.`,
      };
    case 'schedule_shift':
      return {
        subject: `${p} - schedule change`,
        body: `${lead} there's a change to the timeline for "${p}".

${focus}${scheduleLine || 'Please see the project calendar in the app for the latest dates.'}

${progressLine}

I'll keep you posted if anything else moves.`,
      };
    case 'decision_needed':
      return {
        subject: `${p} - need your input`,
        body: `${lead} I need a decision on "${p}".

${focus}[Describe the choice and options here]

Context:
${progressLine}

${budgetBlock}`,
      };
    case 'milestone':
      return {
        subject: `${p} - milestone reached`,
        body: `${lead} we hit a milestone on "${p}".

${focus}${progressLine}

${scheduleLine || ''}

Thanks for bearing with the disruption - next up: [describe what's next].`,
      };
    case 'heads_up':
      return {
        subject: `${p} - quick heads-up`,
        body: `${lead} heads-up about work on "${p}":

${focus}• [Noise / access / water shutoff / parking / etc. - add specifics]

When: [date/time window]
${workBlocks ? `\n${workBlocks}` : scheduleLine ? `\n${scheduleLine}` : ''}

Thanks for your patience.`,
      };
    case 'task_slip':
      return {
        subject: `${p} - timeline slipping`,
        body: `${lead} some work on "${p}" is running behind what we planned.

${focus}${progressLine}

${scheduleLine || "I'll revise dates in the schedule and follow up with a new target."}

${ctx.stuckSummary ? `Where I'm stuck: ${ctx.stuckSummary}\n\n` : ''}I'll share a revised plan shortly.`,
      };
    case 'risk_active':
      return {
        subject: `${p} - risk to flag`,
        body: `${lead} I want you aware of a risk on "${p}".

${focus}${riskBlock || '• [Name the specific risk]\n'}

${progressLine}

Here's what I'm doing about it: [add mitigation steps]`,
      };
    case 'budget_overage':
      return {
        subject: `${p} - spending over budget`,
        body: `${lead} actual costs on "${p}" are above what we budgeted.

${focus}${budgetBlock}

${progressLine}

Let's talk about how we want to handle the gap.`,
      };
    case 'ask_guidance':
      return {
        subject: `${p} - could use your advice`,
        body: `${lead} I'm looking for guidance on "${p}".

${progressLine}

${scheduleLine || 'Schedule: dates not set in the app yet.'}

Where I'm stuck: ${ctx.stuckSummary || '[describe the delay, decision, or problem]'}

${riskBlock ? `${riskBlock}\n\n` : ''}What would help: [specific question or kind of advice]

Thanks for taking a look.`,
      };
    case 'custom':
    default:
      return {
        subject: `${p} - update`,
        body: `${focus}[Write your update here]\n\n${progressLine}`,
      };
  }
}

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  weekly_summary: 'Weekly progress summary',
  budget_change: 'Budget changes',
  schedule_shift: 'Schedule shift or delay',
  decision_needed: 'Decision needed',
  milestone: 'Milestone completion',
  heads_up: 'Heads-up (noise, access, shutoff, etc.)',
  task_slip: 'Task / timeline slipping',
  risk_active: 'Risk became active',
  budget_overage: 'Budget overage',
  ask_guidance: 'Ask for guidance',
  custom: 'Blank',
};

export const DISRUPTION_TYPES = [
  'loud_noise',
  'loss_of_water',
  'loss_of_facilities',
] as const;

export type DisruptionType = (typeof DISRUPTION_TYPES)[number];

export const DISRUPTION_LABELS: Record<DisruptionType, string> = {
  loud_noise: 'Loud noise',
  loss_of_water: 'Loss of water',
  loss_of_facilities: 'Loss of facilities',
};

export function buildDisruptionDraft(
  disruptionType: DisruptionType,
  ctx: DraftContext,
  window: { window_start: string; window_end: string; notes?: string | null },
  audience?: AudienceContext | null,
): { subject: string; body: string } {
  const p = ctx.projectDisplayName;
  const start = new Date(window.window_start);
  const end = new Date(window.window_end);
  const whenLabel =
    !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())
      ? `${start.toLocaleString()} - ${end.toLocaleString()}`
      : '[date/time window]';
  const detail =
    window.notes?.trim() ||
    (disruptionType === 'loud_noise'
      ? 'Loud work (demo, cutting, or similar)'
      : disruptionType === 'loss_of_water'
        ? 'Water service will be interrupted'
        : 'Kitchen/bath or other facilities will be unavailable');
  const focus = audienceFocusBlock(audience, ctx);
  const workBlocks = workBlocksLine(ctx);

  return {
    subject: `${p} - heads-up: ${DISRUPTION_LABELS[disruptionType].toLowerCase()}`,
    body: `Hi - heads-up about work on "${p}":

${focus}• ${detail}

When: ${whenLabel}
${workBlocks ? `\n${workBlocks}` : ''}

Thanks for your patience.`,
  };
}

export const TRIGGER_TYPES = [
  'task_slip',
  'risk_active',
  'budget_overage',
  'milestone_complete',
  'decision_needed',
] as const;

export type TriggerType = (typeof TRIGGER_TYPES)[number];

export const TRIGGER_LABELS: Record<TriggerType, string> = {
  task_slip: 'A task slips vs the plan',
  risk_active: 'A risk needs attention',
  budget_overage: 'Spending exceeds budget',
  milestone_complete: 'A milestone completes',
  decision_needed: 'A decision needs input',
};

/** Maps a trigger row to the best default template for drafting. */
export function templateKeyForTrigger(triggerType: TriggerType): TemplateKey {
  switch (triggerType) {
    case 'task_slip':
      return 'task_slip';
    case 'risk_active':
      return 'risk_active';
    case 'budget_overage':
      return 'budget_overage';
    case 'milestone_complete':
      return 'milestone';
    case 'decision_needed':
      return 'decision_needed';
    default:
      return 'custom';
  }
}
