import { useCallback, useEffect, useState } from 'react';
import { ScrollableDialog } from '@/components/ScrollableDialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import {
  auditTileDurationPriors,
  decideTileLearningProposal,
  listTileLearningProposals,
  loadTileFlywheelHealth,
  tilePublishEvidenceGate,
  type TileStepStatRow,
} from '@/utils/tileDurationFlywheel';
import { isTileFlywheelProject } from '@/utils/tileFlywheelScope';
import type { Project } from '@/interfaces/Project';

interface TileFlywheelAdminWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function TileFlywheelAdminWindow({ open, onOpenChange }: TileFlywheelAdminWindowProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const [tileProjects, setTileProjects] = useState<Pick<Project, 'id' | 'name' | 'category' | 'phases'>[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [stats, setStats] = useState<TileStepStatRow[]>([]);
  const [proposals, setProposals] = useState<Awaited<ReturnType<typeof listTileLearningProposals>>>([]);
  const [audit, setAudit] = useState<ReturnType<typeof auditTileDurationPriors> | null>(null);
  const [busy, setBusy] = useState(false);

  const loadProjects = useCallback(async () => {
    const { data, error } = await supabase
      .from('projects')
      .select('id, name, category, phases, parent_project_id, publish_status')
      .is('parent_project_id', null)
      .order('name');
    if (error) {
      toast({ title: 'Could not load projects', description: error.message, variant: 'destructive' });
      return;
    }
    const tile = (data || []).filter((p) =>
      isTileFlywheelProject({ name: p.name, category: p.category as Project['category'] })
    ) as unknown as Pick<Project, 'id' | 'name' | 'category' | 'phases'>[];
    setTileProjects(tile);
    if (!selectedId && tile[0]) setSelectedId(tile[0].id);
  }, [selectedId, toast]);

  const refresh = useCallback(async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      const [health, props] = await Promise.all([
        loadTileFlywheelHealth(selectedId),
        listTileLearningProposals(selectedId),
      ]);
      setStats(health);
      setProposals(props.filter((p) => p.status === 'open'));
      const project = tileProjects.find((p) => p.id === selectedId);
      if (project) setAudit(auditTileDurationPriors(project as Project));
    } catch (e) {
      toast({
        title: 'Tile flywheel load failed',
        description: e instanceof Error ? e.message : String(e),
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  }, [selectedId, tileProjects, toast]);

  useEffect(() => {
    if (open) void loadProjects();
  }, [open, loadProjects]);

  useEffect(() => {
    if (open && selectedId) void refresh();
  }, [open, selectedId, refresh]);

  const gate = tilePublishEvidenceGate(stats);

  const decide = async (id: string, decision: 'accepted' | 'rejected') => {
    if (!user?.id) return;
    try {
      await decideTileLearningProposal(id, decision, user.id);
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
    <ScrollableDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tile execution flywheel"
      description="P50/P80, strength of knowledge, and actuarial proposals for Tile only"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="border rounded px-2 py-1 text-sm bg-background"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
          >
            {tileProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" onClick={() => void refresh()} disabled={busy}>
            Refresh
          </Button>
          {audit && (
            <Badge variant={audit.ok ? 'secondary' : 'destructive'}>
              Priors {audit.ok ? 'complete' : `${audit.missingTimeEstimation.length + audit.zeroBandSteps.length} gaps`}
            </Badge>
          )}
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
            <TabsTrigger value="health">Step health</TabsTrigger>
            <TabsTrigger value="proposals">Open proposals ({proposals.length})</TabsTrigger>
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
                      No Tile field actuals yet. Completing steps on Tile runs fills this table.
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
              <p className="text-sm text-muted-foreground">No open proposals. SoK gates require enough Tile samples.</p>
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
                  <Button size="sm" onClick={() => void decide(p.id, 'accepted')}>
                    Accept
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => void decide(p.id, 'rejected')}>
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </TabsContent>

          <TabsContent value="audit" className="mt-3 space-y-2 text-sm">
            {!audit && <p className="text-muted-foreground">Select a Tile family root to audit.</p>}
            {audit && (
              <>
                <p>
                  {audit.totalSteps} steps. Missing timeEstimation: {audit.missingTimeEstimation.length}. Zero
                  bands: {audit.zeroBandSteps.length}.
                </p>
                {audit.missingTimeEstimation.slice(0, 20).map((l) => (
                  <p key={l} className="text-destructive text-xs">
                    Missing: {l}
                  </p>
                ))}
                {audit.zeroBandSteps.slice(0, 20).map((l) => (
                  <p key={l} className="text-amber-700 dark:text-amber-400 text-xs">
                    Zero: {l}
                  </p>
                ))}
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </ScrollableDialog>
  );
}
