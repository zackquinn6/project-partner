import type { TemplateKey } from './buildUpdateDraft';
import { DISRUPTION_LABELS, type DisruptionType } from './buildUpdateDraft';

export const DISRUPTION_LEAD_DAYS = 7;

export type ObligationKind = 'cadence' | 'disruption_notice' | 'risk_share';
export type ObligationStatus = 'overdue' | 'due' | 'upcoming';

export type CommunicationObligation = {
  id: string;
  kind: ObligationKind;
  dueAt: Date;
  status: ObligationStatus;
  title: string;
  stakeholderId: string | null;
  stakeholderName: string | null;
  scheduleEventId: string | null;
  riskId: string | null;
  disruptionWindowId: string | null;
  riskShareId: string | null;
  scheduleItemId: string | null;
  draftTemplate: TemplateKey;
  shareLevel?: 'heads_up' | 'ask_guidance';
};

type CadenceInput = {
  id: string;
  stakeholder_id: string | null;
  next_due_at: string | null;
  cadence: string;
};

type DisruptionInput = {
  id: string;
  disruption_type: DisruptionType;
  window_start: string;
  notified_at: string | null;
  schedule_event_id: string | null;
};

type RiskShareInput = {
  id: string;
  risk_id: string;
  stakeholder_id: string;
  share_level: 'heads_up' | 'ask_guidance';
  shared_at: string | null;
  created_at: string;
  risk_title?: string | null;
};

type StakeholderInput = {
  id: string;
  display_name: string;
  concerns: string[];
  purpose: string;
};

function endOfLocalDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function startOfLocalDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function statusForDue(dueAt: Date, now: Date, weekEnd: Date): ObligationStatus | null {
  if (dueAt.getTime() < startOfLocalDay(now).getTime()) return 'overdue';
  if (dueAt.getTime() <= endOfLocalDay(now).getTime()) return 'due';
  if (dueAt.getTime() <= weekEnd.getTime()) return 'upcoming';
  return null;
}

export function disruptionNoticeDueAt(windowStartIso: string): Date {
  return addDays(new Date(windowStartIso), -DISRUPTION_LEAD_DAYS);
}

/** Recipients who typically need living-disruption heads-ups. */
export function suggestDisruptionRecipients(
  stakeholders: StakeholderInput[],
): StakeholderInput[] {
  return stakeholders.filter((s) => {
    if (s.purpose === 'ask_guidance') return false;
    const concerns = s.concerns ?? [];
    return (
      concerns.includes('noise_disruption') ||
      concerns.includes('access') ||
      concerns.includes('safety')
    );
  });
}

export function buildCommunicationObligations(args: {
  now?: Date;
  scheduleItems: CadenceInput[];
  disruptionWindows: DisruptionInput[];
  riskShares: RiskShareInput[];
  stakeholders: StakeholderInput[];
}): CommunicationObligation[] {
  const now = args.now ?? new Date();
  const weekEnd = endOfLocalDay(addDays(now, 7));
  const nameById = new Map(args.stakeholders.map((s) => [s.id, s.display_name]));
  const out: CommunicationObligation[] = [];

  for (const item of args.scheduleItems) {
    if (!item.next_due_at) continue;
    const dueAt = new Date(item.next_due_at);
    if (Number.isNaN(dueAt.getTime())) continue;
    const status = statusForDue(dueAt, now, weekEnd);
    if (!status) continue;
    const stakeholderName = item.stakeholder_id
      ? nameById.get(item.stakeholder_id) ?? null
      : null;
    out.push({
      id: `cadence:${item.id}`,
      kind: 'cadence',
      dueAt,
      status,
      title: stakeholderName ? `Update ${stakeholderName}` : 'Send a progress update',
      stakeholderId: item.stakeholder_id,
      stakeholderName,
      scheduleEventId: null,
      riskId: null,
      disruptionWindowId: null,
      riskShareId: null,
      scheduleItemId: item.id,
      draftTemplate: 'weekly_summary',
    });
  }

  for (const window of args.disruptionWindows) {
    if (window.notified_at) continue;
    const dueAt = disruptionNoticeDueAt(window.window_start);
    if (Number.isNaN(dueAt.getTime())) continue;
    const status = statusForDue(dueAt, now, weekEnd);
    if (!status) continue;
    const label = DISRUPTION_LABELS[window.disruption_type] ?? window.disruption_type;
    const when = new Date(window.window_start);
    const whenLabel = Number.isNaN(when.getTime())
      ? ''
      : when.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    out.push({
      id: `disruption:${window.id}`,
      kind: 'disruption_notice',
      dueAt,
      status,
      title: whenLabel ? `Warn about ${label.toLowerCase()} (${whenLabel})` : `Warn about ${label.toLowerCase()}`,
      stakeholderId: null,
      stakeholderName: null,
      scheduleEventId: window.schedule_event_id,
      riskId: null,
      disruptionWindowId: window.id,
      riskShareId: null,
      scheduleItemId: null,
      draftTemplate: 'heads_up',
    });
  }

  for (const share of args.riskShares) {
    if (share.shared_at) continue;
    const dueAt = new Date(share.created_at);
    if (Number.isNaN(dueAt.getTime())) continue;
    const status = statusForDue(dueAt, now, weekEnd) ?? 'due';
    const stakeholderName = nameById.get(share.stakeholder_id) ?? null;
    const riskTitle = share.risk_title?.trim() || 'a project risk';
    const verb = share.share_level === 'ask_guidance' ? 'Ask' : 'Tell';
    out.push({
      id: `risk_share:${share.id}`,
      kind: 'risk_share',
      dueAt,
      status,
      title: stakeholderName
        ? `${verb} ${stakeholderName} about ${riskTitle}`
        : `${verb} someone about ${riskTitle}`,
      stakeholderId: share.stakeholder_id,
      stakeholderName,
      scheduleEventId: null,
      riskId: share.risk_id,
      disruptionWindowId: null,
      riskShareId: share.id,
      scheduleItemId: null,
      draftTemplate: share.share_level === 'ask_guidance' ? 'ask_guidance' : 'risk_active',
      shareLevel: share.share_level,
    });
  }

  const rank: Record<ObligationStatus, number> = { overdue: 0, due: 1, upcoming: 2 };
  out.sort((a, b) => {
    const rs = rank[a.status] - rank[b.status];
    if (rs !== 0) return rs;
    return a.dueAt.getTime() - b.dueAt.getTime();
  });
  return out;
}

export function cadenceDaysFromLabel(cadence: string): number | null {
  if (cadence === 'weekly') return 7;
  if (cadence === 'biweekly') return 14;
  if (cadence === 'monthly') return 30;
  return null;
}

export function advanceDueAt(from: Date, cadence: string): Date | null {
  const days = cadenceDaysFromLabel(cadence);
  if (days == null) return null;
  return addDays(from, days);
}
