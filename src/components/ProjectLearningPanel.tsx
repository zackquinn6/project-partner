import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import type { Project } from '@/interfaces/Project';
import {
  acceptDurationBucketsProposal,
  acceptOccurrenceProposal,
  auditDurationPriors,
  decideLearningProposal,
  listLearningProposals,
  loadStepDurationHealth,
  publishEvidenceGate,
  type LearningProposalRow,
  type StepDurationStatRow,
} from '@/utils/executionLearning';

interface ProjectLearningPanelProps {
  project: Project;
}

export function ProjectLearningPanel({ project }: ProjectLearningPanelProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [stats, setStats] = useState<StepDurationStatRow[]>([]);
  const [proposals, setProposals] = useState<LearningProposalRow[]>([]);
  const [busy, setBusy] = useState(false);
  const audit = auditDurationPriors(project);
  const templateProjectId = project.id;

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const [health, props] = await Promise.all([
        loadStepDurationHealth(templateProjectId),
        listLearningProposals(templateProjectId),
      ]);
      setStats(health);
      setProposals(props.filter((p) => p.status === 'open'));
    } catch (e) {
      toast({
        title: 'Learning data failed to load',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  }, [templateProjectId, toast]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const gate = publishEvidenceGate(stats);

  const decide = async (proposal: LearningProposalRow, decision: 'accepted' | 'rejected') => {
    if (!user?.id) return;
    try {
      if (decision === 'rejected') {
        await decideLearningProposal(proposal.id, 'rejected', user.id);
      } else if (proposal.proposal_kind === 'occurrence') {
        await acceptOccurrenceProposal(proposal, user.id);
      } else if (proposal.proposal_kind === 'duration_buckets') {
        await acceptDurationBucketsProposal(proposal, user.id);
      } else {
        await decideLearningProposal(proposal.id, 'accepted', user.id);
      }
      toast({ title: decision === 'accepted' ? 'Proposal accepted' : 'Proposal rejected' });
      await refresh();
    } catch (e) {
      toast({
        title: 'Decision failed',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="space-y-4 h-full min-h-0 overflow-y-auto p-2 md:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">Learning</h2>
        <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={busy}>
          Refresh
        </Button>
        <Badge variant={audit.ok ? 'secondary' : 'destructive'}>
          Priors {audit.ok ? 'complete' : `${audit.missingTimeEstimation.length + audit.zeroBandSteps.length} gaps`}
        </Badge>
      </div>

      {gate.reasons.length > 0 && (
        <div className="text-sm text-muted-foreground space-y-1">
          {gate.reasons.map((r) => (
            <p key={r}>{r}</p>
          ))}
        </div>
      )}

      <Tabs defaultValue="health">
        <TabsList>
          <TabsTrigger value="health">Duration health</TabsTrigger>
          <TabsTrigger value="proposals">Proposals ({proposals.length})</TabsTrigger>
          <TabsTrigger value="audit">Content priors</TabsTrigger>
        </TabsList>

        <TabsContent value="health" className="mt-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Step</TableHead>
                <TableHead>n</TableHead>
                <TableHead>SoK</TableHead>
                <TableHead>P50</TableHead>
                <TableHead>P80</TableHead>
                <TableHead>Rework</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stats.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground text-sm">
                    No field actuals yet. Completing steps on project runs fills this table.
                  </TableCell>
                </TableRow>
              )}
              {stats.map((s) => (
                <TableRow key={s.template_step_id}>
                  <TableCell className="font-mono text-xs max-w-[180px] truncate">
                    {s.template_step_id}
                  </TableCell>
                  <TableCell>{s.sample_size}</TableCell>
                  <TableCell>
                    <Badge variant={s.sok_level === 'high' ? 'default' : 'secondary'}>{s.sok_level}</Badge>
                  </TableCell>
                  <TableCell>{s.p50_hours != null ? s.p50_hours.toFixed(2) : '—'}</TableCell>
                  <TableCell>{s.p80_hours != null ? s.p80_hours.toFixed(2) : '—'}</TableCell>
                  <TableCell>
                    {s.rework_count}/{s.completion_count || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="proposals" className="mt-3 space-y-3">
          {proposals.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No open proposals. SoK gates require enough field samples.
            </p>
          )}
          {proposals.map((p) => (
            <div key={p.id} className="border rounded p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{p.proposal_kind}</Badge>
                <Badge variant="outline">SoK {p.sok_level}</Badge>
                <span className="text-xs font-mono text-muted-foreground">{p.template_step_id}</span>
              </div>
              <pre className="text-xs bg-muted/40 p-2 rounded overflow-auto max-h-32">
                {JSON.stringify(p.payload, null, 2)}
              </pre>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void decide(p, 'accepted')}>
                  Accept
                </Button>
                <Button size="sm" variant="outline" onClick={() => void decide(p, 'rejected')}>
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </TabsContent>

        <TabsContent value="audit" className="mt-3 space-y-2 text-sm">
          <p>
            {audit.totalSteps} steps. Missing timeEstimation: {audit.missingTimeEstimation.length}. Zero
            bands: {audit.zeroBandSteps.length}.
          </p>
          {audit.missingTimeEstimation.slice(0, 30).map((l) => (
            <p key={l} className="text-destructive text-xs">
              Missing: {l}
            </p>
          ))}
          {audit.zeroBandSteps.slice(0, 30).map((l) => (
            <p key={`z-${l}`} className="text-amber-700 dark:text-amber-400 text-xs">
              Zero: {l}
            </p>
          ))}
        </TabsContent>
      </Tabs>
    </div>
  );
}
