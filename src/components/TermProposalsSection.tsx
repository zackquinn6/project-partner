import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { HelpCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { TOOLS_LIBRARY_CATEGORIES } from '@/utils/toolCatalogCategory';
import { MATERIALS_LIBRARY_CATEGORIES } from '@/utils/materialCatalogCategory';
import {
  inferVocabProposalCategorization,
  isVocabProposalCategorization,
  type VocabProposalCategorization,
} from '@/utils/vocabProposalCategorization';
import { SHARED_ITEM_TYPE_LABEL } from '@/components/RemovalRequestsWindow';
import { toast } from 'sonner';

import {
  toolioProjectUrl as buildToolioProjectUrl,
  toolioRentalUrl as buildToolioRentalUrl,
} from '@/utils/toolioDeepLinks';

const FIELD_HELP = {
  type: 'Tool = reusable equipment kept and reused. Material = something bought for the job and installed or used up. Wrong type puts it in the wrong library.',
  toolCategory:
    'PPE: worn for safety (gloves, glasses, chaps). Hand Tool: non-powered (hammer, wrench). Power Tool: plugged-in or battery-powered. Other: stands, accessories, and anything that does not fit those three.',
  materialCategory:
    'Consumables: used up on the job (tape, adhesive, sandpaper, bags of fasteners). Components: lasting parts that stay in the finished work (outlet, wax ring, transition strip). PPE: safety gear worn while working.',
  specialty:
    'Common: already in most homes or needed on almost every job (hammer, tape measure) - these appear first in the toolbox picker. Typical: standard for a project type and often rented (circular saw, caulk gun). Specialized: trade-specific or rarely owned (wet saw, specialty PPE).',
} as const;

const SPECIALTY_OPTIONS: { value: string; label: string; hint: string }[] = [
  { value: '1', label: 'Common', hint: 'Most homes already have it, or nearly every job needs it' },
  { value: '2', label: 'Typical', hint: 'Normal for this project type; often rented or borrowed' },
  { value: '3', label: 'Specialized', hint: 'Trade-specific or rarely kept at home' },
];

type ProposalEntity = 'tool' | 'material' | 'project' | 'tool_variation' | 'material_variation';
type ProposalKind = 'inventory_core' | 'project' | 'inventory_variant';

type Proposal = {
  id: string;
  entity: ProposalEntity;
  proposed_key: string;
  proposed_name: string;
  description: string | null;
  proposed_parent_key: string | null;
  requested_by: string;
  toolio_item_kind: ProposalKind;
  status: string;
  created_at: string;
};

type TermOption = { public_key: string; name: string };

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
  for (const row of [...(tools.data ?? []), ...(materials.data ?? [])] as TermOption[]) {
    if (row.public_key && row.name) map[row.public_key] = row.name;
  }
  return map;
}

function proposalDisplayName(proposal: Proposal, parentNames: Record<string, string>): string {
  if (!proposal.proposed_parent_key) return proposal.proposed_name;
  const parentName = parentNames[proposal.proposed_parent_key] ?? proposal.proposed_parent_key;
  return `${parentName} | ${proposal.proposed_name}`;
}

function applyCategorizationToForm(
  categorization: VocabProposalCategorization,
  setEntity: (v: 'tool' | 'material') => void,
  setCategory: (v: string) => void,
  setSpecialty: (v: string) => void,
) {
  setEntity(categorization.entity);
  setCategory(categorization.category);
  setSpecialty(categorization.specialty_scale == null ? '' : String(categorization.specialty_scale));
}

/** AI classification with heuristic fallback. */
async function classifyProposal(proposal: Proposal): Promise<VocabProposalCategorization> {
  const fallback = inferVocabProposalCategorization(
    proposal.proposed_name,
    proposal.description,
    proposal.entity,
  );
  try {
    const { data, error } = await supabase.functions.invoke('classify-vocab-proposal', {
      body: {
        name: proposal.proposed_name,
        description: proposal.description,
        proposed_entity: proposal.entity,
      },
    });
    if (error) throw error;
    if (isVocabProposalCategorization(data)) {
      return { ...data, source: 'ai' };
    }
  } catch {
    // Fall through to heuristic when the edge function is undeployed or fails.
  }
  return fallback;
}

function toolioProposalUrl(proposal: Proposal): string | null {
  if (!proposal.proposed_key) return null;
  if (proposal.toolio_item_kind === 'inventory_core' || proposal.toolio_item_kind === 'inventory_variant') {
    return buildToolioRentalUrl(proposal.proposed_key);
  }
  if (proposal.toolio_item_kind === 'project') {
    return buildToolioProjectUrl(proposal.proposed_key);
  }
  return null;
}

function openToolioProductPopup(url: string) {
  const width = Math.min(1100, Math.max(720, window.screen.availWidth - 80));
  const height = Math.min(900, Math.max(640, window.screen.availHeight - 80));
  const left = Math.max(0, Math.round((window.screen.availWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));
  const features = `popup=yes,noopener,noreferrer,width=${width},height=${height},left=${left},top=${top}`;
  const win = window.open(url, 'toolio-product-detail', features);
  if (!win) {
    toast.error('Allow popups to open the Toolio product page');
  }
}

function FieldLabel({ htmlFor, label, help }: { htmlFor?: string; label: string; help: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
            aria-label={`${label} help`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={6} className="z-[250] max-w-sm text-xs leading-snug">
          {help}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

async function loadExistingTerms(proposal: Proposal): Promise<TermOption[]> {
  if (proposal.toolio_item_kind === 'inventory_variant') {
    if (!proposal.proposed_parent_key) return [];
    const isTool = proposal.entity === 'tool_variation';
    const parentTable = isTool ? 'tools' : 'materials';
    const childTable = isTool ? 'tool_variations' : 'materials_variants';
    const parentCol = isTool ? 'core_item_id' : 'material_id';
    const { data: parent, error: parentError } = await (supabase.from(parentTable as any) as any)
      .select('id')
      .eq('public_key', proposal.proposed_parent_key)
      .maybeSingle();
    if (parentError) throw parentError;
    if (!parent?.id) return [];
    const { data, error } = await (supabase.from(childTable as any) as any)
      .select('public_key, name')
      .eq(parentCol, parent.id)
      .not('public_key', 'is', null);
    if (error) throw error;
    return ((data ?? []) as TermOption[]).sort((a, b) => a.name.localeCompare(b.name));
  }

  const queries =
    proposal.toolio_item_kind === 'inventory_core'
      ? [supabase.from('tools' as any).select('public_key, name'), supabase.from('materials' as any).select('public_key, name')]
      : [
          supabase.from('projects' as any).select('public_key, name').is('parent_project_id', null),
          supabase.from('project_categories' as any).select('public_key, name'),
        ];
  const results = await Promise.all(queries.map((query) => query as any));
  const rows: TermOption[] = [];
  for (const { data, error } of results) {
    if (error) throw error;
    rows.push(...((data ?? []) as TermOption[]));
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

interface TermProposalsSectionProps {
  onOpenCountChange?: (count: number) => void;
  approveAllRef?: MutableRefObject<(() => Promise<void>) | null>;
  reloadRef?: MutableRefObject<(() => Promise<void>) | null>;
}

/**
 * Items Toolio adds that match no shared item by name. Each one is added as a new item or pointed to
 * an existing item; Toolio links its product or project either way.
 */
export function TermProposalsSection({
  onOpenCountChange,
  approveAllRef,
  reloadRef,
}: TermProposalsSectionProps) {
  const { user } = useAuth();
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [parentNames, setParentNames] = useState<Record<string, string>>({});
  const [active, setActive] = useState<Proposal | null>(null);
  const [mode, setMode] = useState<'approve' | 'map'>('approve');
  const [entity, setEntity] = useState<'tool' | 'material'>('tool');
  const [category, setCategory] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [existingKey, setExistingKey] = useState('');
  const [existingTerms, setExistingTerms] = useState<TermOption[]>([]);
  const [categorizationSource, setCategorizationSource] = useState<'heuristic' | 'ai' | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const openSeqRef = useRef(0);
  const userEditedCategorizationRef = useRef(false);

  const load = useCallback(async () => {
    const { data, error } = await (supabase.from('vocab_term_proposals' as any) as any)
      .select('*')
      .eq('status', 'open')
      .order('created_at', { ascending: true });
    if (error) {
      toast.error(`Could not load new items: ${error.message}`);
      return;
    }
    const rows = (data ?? []) as Proposal[];
    try {
      setParentNames(
        await resolveParentNamesByKey(rows.map((r) => r.proposed_parent_key).filter(Boolean) as string[]),
      );
    } catch (parentError) {
      toast.error(
        `Could not load parent names: ${parentError instanceof Error ? parentError.message : String(parentError)}`,
      );
      setParentNames({});
    }
    setProposals(rows);
    onOpenCountChange?.(rows.length);
  }, [onOpenCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!reloadRef) return;
    reloadRef.current = load;
    return () => {
      reloadRef.current = null;
    };
  }, [load, reloadRef]);

  const open = async (proposal: Proposal) => {
    const seq = ++openSeqRef.current;
    userEditedCategorizationRef.current = false;
    setActive(proposal);
    setMode('approve');
    setExistingKey('');
    setCategorizationSource(null);
    const heuristic = inferVocabProposalCategorization(
      proposal.proposed_name,
      proposal.description,
      proposal.entity,
    );
    applyCategorizationToForm(heuristic, setEntity, setCategory, setSpecialty);
    setCategorizationSource('heuristic');
    setClassifying(proposal.toolio_item_kind === 'inventory_core');
    try {
      setExistingTerms(await loadExistingTerms(proposal));
    } catch (error) {
      toast.error(`Could not load items: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (proposal.toolio_item_kind === 'inventory_core') {
      const classified = await classifyProposal(proposal);
      if (seq !== openSeqRef.current || userEditedCategorizationRef.current) {
        setClassifying(false);
        return;
      }
      applyCategorizationToForm(classified, setEntity, setCategory, setSpecialty);
      setCategorizationSource(classified.source);
      setClassifying(false);
    }
  };

  const callApprove = async (
    proposal: Proposal,
    email: string,
    categorization?: VocabProposalCategorization | null,
  ) => {
    const isProduct = proposal.toolio_item_kind === 'inventory_core';
    const cat = isProduct
      ? categorization ?? (await classifyProposal(proposal))
      : null;
    const { data, error } = await supabase.rpc('vocab_decide_proposal' as any, {
      p_proposal_id: proposal.id,
      p_decision: 'approve',
      p_existing_key: null,
      p_entity: cat?.entity ?? null,
      p_category: cat?.category ?? null,
      p_specialty_scale: cat?.entity === 'tool' ? cat.specialty_scale : null,
      p_email: email,
    });
    if (error) {
      toast.error(error.message);
      return null;
    }
    const decided = Array.isArray(data) ? data[0] : data;
    return (decided as { status?: string } | null)?.status === 'mapped' ? 'mapped' : 'approved';
  };

  const approveOne = async (proposal: Proposal) => {
    if (!user?.email) {
      toast.error('Sign in again to approve items');
      return;
    }
    setBusyId(proposal.id);
    const result = await callApprove(proposal, user.email);
    setBusyId(null);
    if (!result) return;
    toast.success(
      result === 'mapped'
        ? `Linked "${proposal.proposed_name}" to an existing item`
        : `Added "${proposal.proposed_name}"`,
    );
    void load();
  };

  const approveAll = useCallback(async () => {
    if (!user?.email) {
      toast.error('Sign in again to approve items');
      return;
    }
    if (proposals.length === 0) {
      toast.message('Nothing waiting to approve');
      return;
    }
    const email = user.email;
    setBusy(true);
    let added = 0;
    let linked = 0;
    for (const proposal of proposals) {
      const result = await callApprove(proposal, email);
      if (!result) {
        setBusy(false);
        void load();
        return;
      }
      if (result === 'mapped') linked += 1;
      else added += 1;
    }
    setBusy(false);
    if (added > 0 && linked > 0) {
      toast.success(`Added ${added} item${added === 1 ? '' : 's'} and linked ${linked} to existing items`);
    } else if (linked > 0) {
      toast.success(`Linked ${linked} item${linked === 1 ? '' : 's'} to existing items`);
    } else {
      toast.success(`Added ${added} item${added === 1 ? '' : 's'}`);
    }
    void load();
  }, [proposals, user?.email, load]);

  useEffect(() => {
    if (!approveAllRef) return;
    approveAllRef.current = approveAll;
    return () => {
      approveAllRef.current = null;
    };
  }, [approveAll, approveAllRef]);

  const decide = async () => {
    if (!active || !user?.email) return;
    const isProduct = active.toolio_item_kind === 'inventory_core';
    if (mode === 'map' && !existingKey) return toast.error('Choose an existing item');
    if (mode === 'approve' && isProduct && !category) return toast.error('Choose a category');
    if (mode === 'approve' && isProduct && entity === 'tool' && !specialty) return toast.error('Choose a specialty scale');
    setBusy(true);
    const { data, error } = await supabase.rpc('vocab_decide_proposal' as any, {
      p_proposal_id: active.id,
      p_decision: mode,
      p_existing_key: mode === 'map' ? existingKey : null,
      p_entity: mode === 'approve' && isProduct ? entity : null,
      p_category: mode === 'approve' && isProduct ? category : null,
      p_specialty_scale: mode === 'approve' && isProduct && entity === 'tool' ? Number(specialty) : null,
      p_email: user.email,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    const decided = Array.isArray(data) ? data[0] : data;
    const mapped = mode === 'map' || (decided as { status?: string } | null)?.status === 'mapped';
    toast.success(mapped ? `Linked "${active.proposed_name}" to an existing item` : `Added "${active.proposed_name}"`);
    setActive(null);
    void load();
  };

  const isProduct = active?.toolio_item_kind === 'inventory_core';
  const isVariant = active?.toolio_item_kind === 'inventory_variant';
  const categories = entity === 'tool' ? [...TOOLS_LIBRARY_CATEGORIES] : [...MATERIALS_LIBRARY_CATEGORIES];
  const categoryHelp = entity === 'tool' ? FIELD_HELP.toolCategory : FIELD_HELP.materialCategory;
  const kindLabel = isVariant ? 'variation' : isProduct ? 'product' : 'project';

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">New items from Toolio</h3>
      {proposals.length === 0 ? (
        <p className="text-sm text-muted-foreground">None waiting.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {proposals.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <div className="font-medium">{proposalDisplayName(p, parentNames)}</div>
                <div className="text-xs text-muted-foreground">
                  {SHARED_ITEM_TYPE_LABEL[p.entity] ?? p.entity}
                  {' · '}
                  {p.requested_by}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button size="sm" variant="outline" onClick={() => open(p)} disabled={busy || busyId === p.id}>
                  Review
                </Button>
                <Button size="sm" onClick={() => void approveOne(p)} disabled={busy || busyId === p.id}>
                  Approve
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!active} onOpenChange={(o) => !o && setActive(null)}>
        <DialogContent className="z-[230] sm:max-w-lg" overlayClassName="z-[220] md:top-16">
          <TooltipProvider delayDuration={150}>
            <DialogHeader>
              <DialogTitle>
                {active ? proposalDisplayName(active, parentNames) : null}
              </DialogTitle>
              {active?.description ? (
                <p className="text-sm text-muted-foreground">{active.description}</p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <DialogDescription className="flex-1">
                  Toolio added this {kindLabel} and found no shared item with the same name.
                </DialogDescription>
                {active && toolioProposalUrl(active) ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0"
                    onClick={() => {
                      const url = toolioProposalUrl(active);
                      if (url) openToolioProductPopup(url);
                    }}
                  >
                    See more details
                  </Button>
                ) : null}
              </div>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex gap-2">
                <Button size="sm" variant={mode === 'approve' ? 'default' : 'outline'} onClick={() => setMode('approve')}>
                  Add as new item
                </Button>
                <Button size="sm" variant={mode === 'map' ? 'default' : 'outline'} onClick={() => setMode('map')}>
                  Use existing item
                </Button>
              </div>
              {mode === 'approve' && isProduct ? (
                <>
                  {classifying || categorizationSource ? (
                    <p className="text-xs text-muted-foreground">
                      {classifying
                        ? 'Suggesting type, category, and specialty…'
                        : categorizationSource === 'ai'
                          ? 'Suggested by AI from the Toolio name and description.'
                          : 'Suggested from the Toolio name and description.'}
                    </p>
                  ) : null}
                  <div className="space-y-2">
                    <FieldLabel label="Type" help={FIELD_HELP.type} />
                    <Select
                      value={entity}
                      onValueChange={(v) => {
                        userEditedCategorizationRef.current = true;
                        setEntity(v as 'tool' | 'material');
                        setCategory('');
                        setSpecialty('');
                        setCategorizationSource(null);
                      }}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent className="z-[240]">
                        <SelectItem value="tool">Tool</SelectItem>
                        <SelectItem value="material">Material</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <FieldLabel label="Category" help={categoryHelp} />
                    <Select
                      value={category}
                      onValueChange={(v) => {
                        userEditedCategorizationRef.current = true;
                        setCategory(v);
                        setCategorizationSource(null);
                      }}
                    >
                      <SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger>
                      <SelectContent className="z-[240]">
                        {categories.map((c) => (
                          <SelectItem key={c} value={c}>{c}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {entity === 'tool' ? (
                    <div className="space-y-2">
                      <FieldLabel label="Specialty scale" help={FIELD_HELP.specialty} />
                      <Select
                        value={specialty}
                        onValueChange={(v) => {
                          userEditedCategorizationRef.current = true;
                          setSpecialty(v);
                          setCategorizationSource(null);
                        }}
                      >
                        <SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger>
                        <SelectContent className="z-[240]">
                          {SPECIALTY_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value} textValue={opt.label}>
                              <span className="flex flex-col items-start gap-0.5 py-0.5">
                                <span>{opt.label}</span>
                                <span className="text-xs font-normal text-muted-foreground">{opt.hint}</span>
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                </>
              ) : null}
              {mode === 'approve' && isVariant && active?.proposed_parent_key ? (
                <p className="text-sm text-muted-foreground">
                  Creates a variation under {parentNames[active.proposed_parent_key] ?? active.proposed_parent_key}.
                </p>
              ) : null}
              {mode === 'map' ? (
                <div className="space-y-2">
                  <Label>Existing item</Label>
                  <Select value={existingKey} onValueChange={setExistingKey}>
                    <SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger>
                    <SelectContent className="z-[240] max-h-72">
                      {existingTerms.map((t) => (
                        <SelectItem key={t.public_key} value={t.public_key}>{t.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setActive(null)} disabled={busy}>Cancel</Button>
              <Button onClick={decide} disabled={busy}>{mode === 'approve' ? 'Add item' : 'Use this item'}</Button>
            </DialogFooter>
          </TooltipProvider>
        </DialogContent>
      </Dialog>
    </div>
  );
}