import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { TermProposalsSection } from '@/components/TermProposalsSection';
import { toast } from 'sonner';

export type SharedItemType =
  | 'tool'
  | 'material'
  | 'project'
  | 'category'
  | 'tool_variation'
  | 'material_variation';

export const SHARED_ITEM_TYPE_LABEL: Record<SharedItemType, string> = {
  tool: 'Tool',
  material: 'Material',
  project: 'Project',
  category: 'Category',
  tool_variation: 'Tool variation',
  material_variation: 'Material variation',
};

type RemovalRequest = {
  id: string;
  public_key: string;
  item_name: string;
  vocab_keys: { entity: SharedItemType; parent_public_key: string | null };
  requested_by_app: 'pp' | 'toolio';
  requested_by_email: string;
  reason: string | null;
  replacement_key: string | null;
  replacement_name: string | null;
  pp_decision: 'approve' | 'reject' | null;
  toolio_decision: 'approve' | 'reject' | null;
  status: 'open' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
};

const APP_LABEL = { pp: 'Project Partner', toolio: 'Toolio' } as const;

async function resolveParentNamesByKey(parentKeys: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(parentKeys.filter(Boolean))];
  if (unique.length === 0) return {};
  const [tools, materials] = await Promise.all([
    (supabase.from('tools' as any) as any).select('public_key, name').in('public_key', unique),
    (supabase.from('materials' as any) as any).select('public_key, name').in('public_key', unique),
  ]);
  if (tools.error) throw tools.error;
  if (materials.error) throw materials.error;
  const map: Record<string, string> = {};
  for (const row of [...(tools.data ?? []), ...(materials.data ?? [])] as { public_key: string; name: string }[]) {
    if (row.public_key && row.name) map[row.public_key] = row.name;
  }
  return map;
}

function removalItemLabel(request: RemovalRequest, parentNames: Record<string, string>): string {
  const parentKey = request.vocab_keys?.parent_public_key;
  if (!parentKey) return request.item_name;
  const parentName = parentNames[parentKey] ?? parentKey;
  return `${parentName} | ${request.item_name}`;
}

interface RemovalRequestsWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Two-sided removal of shared items: both apps approve before an item is removed. */
export function RemovalRequestsWindow({ open, onOpenChange }: RemovalRequestsWindowProps) {
  const { user } = useAuth();
  const [requests, setRequests] = useState<RemovalRequest[]>([]);
  const [parentNames, setParentNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proposalCount, setProposalCount] = useState(0);
  const [approvingAll, setApprovingAll] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const approveAllRef = useRef<(() => Promise<void>) | null>(null);
  const proposalsReloadRef = useRef<(() => Promise<void>) | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await (supabase.from('vocab_removal_requests' as any) as any)
      .select('*, vocab_keys!vocab_removal_requests_public_key_fkey(entity, parent_public_key)')
      .order('created_at', { ascending: false });
    setLoading(false);
    if (error) {
      toast.error(`Could not load removal requests: ${error.message}`);
      return;
    }
    const rows = (data ?? []) as RemovalRequest[];
    try {
      setParentNames(
        await resolveParentNamesByKey(
          rows
            .map((r) => r.vocab_keys?.parent_public_key)
            .filter((key): key is string => typeof key === 'string' && key.length > 0),
        ),
      );
    } catch (parentError) {
      toast.error(
        `Could not load parent names: ${parentError instanceof Error ? parentError.message : String(parentError)}`,
      );
      setParentNames({});
    }
    setRequests([...rows.filter((r) => r.status === 'open'), ...rows.filter((r) => r.status !== 'open')]);
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const act = async (request: RemovalRequest, action: 'approve' | 'reject' | 'cancel') => {
    if (!user?.email) {
      toast.error('Sign in again to act on removal requests');
      return;
    }
    const label = removalItemLabel(request, parentNames);
    setBusyId(request.id);
    const { error } =
      action === 'cancel'
        ? await supabase.rpc('vocab_cancel_removal' as any, { p_request_id: request.id, p_app: 'pp', p_email: user.email })
        : await supabase.rpc('vocab_decide_removal' as any, {
            p_request_id: request.id,
            p_app: 'pp',
            p_decision: action,
            p_email: user.email,
          });
    setBusyId(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(
      action === 'approve'
        ? `"${label}" removed`
        : action === 'reject'
          ? `Kept "${label}"`
          : 'Request cancelled',
    );
    void load();
  };

  const handleApproveAll = async () => {
    if (!approveAllRef.current) return;
    setApprovingAll(true);
    try {
      await approveAllRef.current();
    } finally {
      setApprovingAll(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke('toolio-account', {
        body: { action: 'admin_sync' },
      });
      if (error) {
        const context = (error as { context?: Response }).context;
        const parsed =
          context instanceof Response
            ? ((await context.json().catch(() => null)) as { error?: string } | null)
            : null;
        throw new Error(parsed?.error ?? error.message);
      }
      if (data?.error) throw new Error(typeof data.error === 'string' ? data.error : 'Sync failed');
      const applied = typeof data?.applied === 'number' ? data.applied : null;
      toast.success(
        applied == null
          ? 'Synced with Toolio'
          : `Synced: ${applied} change${applied === 1 ? '' : 's'} applied`,
      );
      await Promise.all([load(), proposalsReloadRef.current?.() ?? Promise.resolve()]);
    } catch (syncError) {
      toast.error(syncError instanceof Error ? syncError.message : 'Could not sync with Toolio');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(95vh,calc(100dvh-2rem))] w-[95vw] flex-col overflow-hidden md:max-h-[calc(100dvh-6rem)] md:max-w-6xl">
        <DialogHeader className="shrink-0 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <DialogTitle>Toolio Sync</DialogTitle>
              <DialogDescription>
                Shared categories, projects, tools, and materials change only when Project Partner and Toolio both approve.
              </DialogDescription>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 self-start">
              <Button
                variant="outline"
                disabled={syncing || approvingAll}
                onClick={() => void handleSyncNow()}
              >
                Sync Now
              </Button>
              {proposalCount > 0 ? (
                <Button disabled={approvingAll || syncing} onClick={() => void handleApproveAll()}>
                  Approve all
                </Button>
              ) : null}
            </div>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          <TermProposalsSection
            onOpenCountChange={setProposalCount}
            approveAllRef={approveAllRef}
            reloadRef={proposalsReloadRef}
          />
          <h3 className="text-sm font-semibold">Removal requests</h3>
          <div className="rounded-md border">
            {loading ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Loading...</p>
            ) : requests.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">No removal requests.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Asked by</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Replace with</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{removalItemLabel(r, parentNames)}</TableCell>
                      <TableCell className="text-xs">{SHARED_ITEM_TYPE_LABEL[r.vocab_keys.entity]}</TableCell>
                      <TableCell className="text-xs">
                        {APP_LABEL[r.requested_by_app]}
                        <div className="text-muted-foreground">{r.requested_by_email}</div>
                      </TableCell>
                      <TableCell className="max-w-xs text-xs">{r.reason ?? '-'}</TableCell>
                      <TableCell className="text-xs">{r.replacement_name ?? '-'}</TableCell>
                      <TableCell>
                        <Badge variant={r.status === 'open' ? 'default' : 'secondary'}>{r.status}</Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        {r.status === 'open' && r.requested_by_app === 'toolio' ? (
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => act(r, 'reject')}>
                              Keep
                            </Button>
                            <Button size="sm" variant="destructive" disabled={busyId === r.id} onClick={() => act(r, 'approve')}>
                              Remove
                            </Button>
                          </div>
                        ) : r.status === 'open' ? (
                          <div className="flex items-center justify-end gap-2">
                            <span className="text-xs text-muted-foreground">Waiting for Toolio</span>
                            <Button size="sm" variant="outline" disabled={busyId === r.id} onClick={() => act(r, 'cancel')}>
                              Cancel
                            </Button>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}