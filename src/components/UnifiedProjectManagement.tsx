import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useProject } from '@/contexts/ProjectContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { GitBranch, Plus, Edit, Archive, Eye, CheckCircle, Clock, ArrowRight, AlertTriangle, Settings, Save, X, RefreshCw, Lock, Trash2, ChevronDown, Sparkles, Shield, Info, BookOpen, BarChart3, Network, LayoutGrid, TrendingUp } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Database, Json } from '@/integrations/supabase/types';
import { toast } from 'sonner';
import { Separator } from '@/components/ui/separator';
import { useButtonTracker } from '@/hooks/useButtonTracker';
import { useAuth } from '@/contexts/AuthContext';
import { useUserRole } from '@/hooks/useUserRole';
import { useProjectOwner } from '@/hooks/useProjectOwner';
import { ProjectImageManager } from '@/components/ProjectImageManager';
import { AIProjectGenerator } from '@/components/AIProjectGenerator';
import { useAiFeatureSettings } from '@/hooks/useAiFeatureSettings';
import { PFMEAManagement } from '@/components/PFMEAManagement';
import { ProjectLearningPanel } from '@/components/ProjectLearningPanel';
import { ProjectVisualizerDialog } from '@/components/ProjectVisualizerDialog';
import { StructureManager } from '@/components/StructureManager';
import type { Project as AppContextProject, Phase } from '@/interfaces/Project';
import { RequestRemovalDialog } from '@/components/RequestRemovalDialog';
import { PlanningGuideWindow, type PlanningGuideTab } from '@/components/PlanningGuideWindow';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { calculateProjectTimeEstimate, formatScalingUnit } from '@/utils/projectTimeEstimation';
import { loadBrokenRiskReferences } from '@/utils/riskReferenceValidation';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

interface Project {
  id: string;
  name: string;
  description: string;
  publish_status: 'draft' | 'beta-testing' | 'published' | 'archived';
  revision_number: number;
  parent_project_id: string | null;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  beta_released_at: string | null;
  archived_at: string | null;
  revision_notes: string | null;
  category: string[] | null;
  effort_level: string | null;
  skill_level: string | null;
  estimated_time: string | null;
  estimated_total_time: string | null;
  typical_project_size: number | null;
  scaling_unit: string | null;
  item_type: string | null;
  project_challenges: string | null;
  budget_per_unit: string | null;
  budget_per_typical_size: string | null;
  project_type?: 'primary' | 'secondary';
  created_by: string;
  owner_id: string | null;
  phases?: any; // JSON field for phases
  images?: string[]; // Array of image URLs
  cover_image?: string | null; // URL of cover image
  is_popular?: boolean;
  is_standard?: boolean | null;
  is_foundational?: boolean;
  foundation_project_id?: string | null;
  visibility_status?: 'default' | 'coming-soon' | 'hidden';
  release_date?: string | null;
}

function unifiedTemplateRowToContextProject(p: Project): AppContextProject {
  return {
    id: p.id,
    name: p.name,
    description: p.description || '',
    createdAt: new Date(p.created_at),
    updatedAt: new Date(p.updated_at),
    publishStatus: p.publish_status,
    category: p.category ?? [],
    phases: [],
  };
}

interface UnifiedProjectManagementProps {
  onEditWorkflow?: () => void;
  onOpenAnalytics?: () => void;
}
export function UnifiedProjectManagement({
  onEditWorkflow,
  onOpenAnalytics
}: UnifiedProjectManagementProps = {}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isAdmin, loading: roleLoading } = useUserRole();
  const { hasProjectOwnerRole } = useProjectOwner();
  const { aiProjectGeneratorEnabled } = useAiFeatureSettings();
  const {
    addProject,
    setCurrentProject,
    currentProject
  } = useProject();
  const pfmeaProcessMapRestoreRef = useRef<AppContextProject | null>(null);
  const pfmeaProcessMapDidStashRef = useRef(false);
  const [pfmeaProcessMapOpen, setPfmeaProcessMapOpen] = useState(false);
  const [pfmeaDataRefreshNonce, setPfmeaDataRefreshNonce] = useState(0);
  const [pfmeaTargetProjectId, setPfmeaTargetProjectId] = useState<string | null>(null);
  const {
    trackClick
  } = useButtonTracker();
  const [projects, setProjects] = useState<Project[]>([]);
  /** Keeps latest list for fetchProjects without adding `projects` to useCallback deps (stale closure). */
  const projectsRef = useRef<Project[]>(projects);
  projectsRef.current = projects;
  const editingProjectRef = useRef(false);
  const selectedProjectIdRef = useRef<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [projectRevisions, setProjectRevisions] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  /** Revisions tab only — decoupled from project list refresh so list fetches do not wipe workflow UI */
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [editingProject, setEditingProject] = useState(false);

  useEffect(() => {
    editingProjectRef.current = editingProject;
  }, [editingProject]);

  useEffect(() => {
    selectedProjectIdRef.current = selectedProject?.id ?? null;
  }, [selectedProject?.id]);
  const [editedProject, setEditedProject] = useState<Partial<Project>>({});
  const [activeView, setActiveView] = useState<'details' | 'revisions'>('details');
  const [projectSearch, setProjectSearch] = useState('');

  // Calculate time estimates reactively - recalculates when phases, time estimates, or scaling unit change
  // Using JSON.stringify for phases to detect deep changes in time estimates within steps
  const projectTimeEstimate = useMemo(() => {
    if (!selectedProject || !selectedProject.phases || selectedProject.phases.length === 0) {
      return null;
    }
    return calculateProjectTimeEstimate(selectedProject as any);
  }, [
    selectedProject?.id, // Recalculate when project changes
    selectedProject?.scaling_unit, // Recalculate when scaling unit changes
    // Stringify phases to detect changes in nested time estimates
    // This ensures recalculation when time estimates in steps change
    selectedProject?.phases ? JSON.stringify(selectedProject.phases) : null
  ]);

  // Dialog states
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [createRevisionDialogOpen, setCreateRevisionDialogOpen] = useState(false);
  const [createProjectDialogOpen, setCreateProjectDialogOpen] = useState(false);
  const [resetRevisionsDialogOpen, setResetRevisionsDialogOpen] = useState(false);
  const [selectedRevision, setSelectedRevision] = useState<Project | null>(null);
  const [newStatus, setNewStatus] = useState<'beta-testing' | 'published'>('beta-testing');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [revisionNotes, setRevisionNotes] = useState('');
  const [newProject, setNewProject] = useState<{
    item: string;
    action: string;
    actionCustom: string;
    description: string;
    categories: string[];
    effort_level: string;
    skill_level: string;
    scaling_unit: string;
    item_type: string;
    project_type: 'primary' | 'secondary';
  }>({
    item: '',
    action: '',
    actionCustom: '',
    description: '',
    categories: [],
    effort_level: 'Medium',
    skill_level: 'Intermediate',
    scaling_unit: '',
    item_type: '',
    project_type: 'primary'
  });
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [aiProjectGeneratorOpen, setAiProjectGeneratorOpen] = useState(false);
  const [planningGuideOpen, setPlanningGuideOpen] = useState(false);
  const [planningGuideInitialTab, setPlanningGuideInitialTab] = useState<PlanningGuideTab | null>(null);
  const [pfmeaOpen, setPfmeaOpen] = useState(false);
  const [learningOpen, setLearningOpen] = useState(false);
  const [learningProject, setLearningProject] = useState<AppContextProject | null>(null);
  const [projectVisualizerOpen, setProjectVisualizerOpen] = useState(false);
  const closePfmeaProcessMap = useCallback(() => {
    if (pfmeaProcessMapDidStashRef.current) {
      setCurrentProject(pfmeaProcessMapRestoreRef.current);
      pfmeaProcessMapDidStashRef.current = false;
      setPfmeaDataRefreshNonce((n) => n + 1);
    }
    setPfmeaProcessMapOpen(false);
  }, [setCurrentProject]);
  const openPfmeaProcessMap = useCallback(() => {
    if (!selectedProject) {
      toast.error('Select a project before opening Process Map');
      return;
    }
    pfmeaProcessMapRestoreRef.current = currentProject;
    pfmeaProcessMapDidStashRef.current = true;
    setCurrentProject(unifiedTemplateRowToContextProject(selectedProject));
    setPfmeaProcessMapOpen(true);
  }, [selectedProject, currentProject, setCurrentProject]);

  const openProcessMapForProject = useCallback(
    (projectRow: Project) => {
      pfmeaProcessMapRestoreRef.current = currentProject;
      pfmeaProcessMapDidStashRef.current = true;
      setCurrentProject(unifiedTemplateRowToContextProject(projectRow));
      setPfmeaProcessMapOpen(true);
    },
    [currentProject, setCurrentProject]
  );

  const openPfmeaForProjectId = useCallback((projectId: string) => {
    setPfmeaTargetProjectId(projectId);
    setPfmeaOpen(true);
  }, []);

  const openLearningForProject = useCallback(async (projectRow: Project) => {
    let phases = (projectRow.phases as Phase[]) || [];
    if (!phases.length) {
      const { data } = await supabase.from('projects').select('phases').eq('id', projectRow.id).maybeSingle();
      phases = (data?.phases as unknown as Phase[]) || [];
    }
    setLearningProject({
      id: projectRow.id,
      name: projectRow.name,
      description: projectRow.description || '',
      createdAt: new Date(projectRow.created_at),
      updatedAt: new Date(projectRow.updated_at),
      publishStatus: projectRow.publish_status,
      category: projectRow.category ?? [],
      phases,
    });
    setLearningOpen(true);
  }, []);
  const [removalTarget, setRemovalTarget] = useState<{ publicKey: string; name: string } | null>(null);
  /** Category vocabulary shared with Toolio; projects may only use these names. */
  const [projectCategories, setProjectCategories] = useState<string[]>([]);
  useEffect(() => {
    void (async () => {
      const { data, error } = await (supabase.from('project_categories' as any) as any)
        .select('name')
        .order('name', { ascending: true });
      if (error) {
        console.error('Error loading project categories:', error);
        toast.error('Failed to load project categories');
        return;
      }
      setProjectCategories(((data ?? []) as { name: string }[]).map((row) => row.name));
    })();
  }, []);

  const ProjectTypeTooltip = () => (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0} className="inline-flex items-center justify-center rounded-full p-1 cursor-help text-muted-foreground hover:text-foreground">
            <Info className="w-4 h-4" />
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs">
          <p className="font-semibold mb-1">Primary vs Secondary Projects</p>
          <p>Primary projects can stand on their own (e.g., build a deck, paint a room, install tile flooring).</p>
          <p className="mt-2">Secondary projects typically support other work (e.g., demo tile floors, install baseboard, apply self-leveling concrete).</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
  const fetchProjects = useCallback(async () => {
    try {
      // Only swap the revisions tab for a full-page spinner on the first load (empty list).
      // After that, refresh in the background so in-progress edits and scroll position are not wiped.
      if (projectsRef.current.length === 0) {
        setLoading(true);
      }
      const {
        data,
        error
      } = await supabase.from('projects').select('*').is('parent_project_id', null).order('updated_at', {
        ascending: false
      });
      if (error) throw error;

      // Map diy_length_challenges to project_challenges for consistency
      const mappedData = (data || []).map((project: any) => ({
        ...project,
        project_challenges: project.project_challenges ?? project.diy_length_challenges ?? null,
        project_type: project.project_type || 'primary',
        is_foundational: project.is_foundational === true,
        foundation_project_id: project.foundation_project_id ?? null,
        is_standard: project.is_standard ?? null,
      })) as unknown as Project[];

      let nextList: Project[];

      // If project owner (non-admin), restrict to projects they are assigned to
      if (user && hasProjectOwnerRole && !isAdmin) {
        const { data: ownerRows, error: ownerError } = await supabase
          .from('project_owners')
          .select('project_id')
          .eq('user_id', user.id)
          .is('invitation_status', null);
        if (ownerError) {
          toast.error('Failed to load your project assignments');
          setProjects([]);
          return;
        }
        const ownedProjectIds = new Set((ownerRows ?? []).map((r: { project_id: string }) => r.project_id));
        if (ownedProjectIds.size === 0) {
          setProjects([]);
          return;
        }
        // Resolve to parent project ids (project_owners may reference parent or revision)
        const { data: projectRows } = await supabase
          .from('projects')
          .select('id, parent_project_id')
          .in('id', Array.from(ownedProjectIds));
        const parentIds = new Set(
          (projectRows ?? []).map((p: { id: string; parent_project_id: string | null }) =>
            p.parent_project_id ?? p.id
          )
        );
        nextList = mappedData.filter((p) => parentIds.has(p.id));
        setProjects(nextList);
      } else {
        nextList = mappedData;
        setProjects(nextList);
      }

      const sid = selectedProjectIdRef.current;
      if (sid && !editingProjectRef.current) {
        const row = nextList.find((p) => p.id === sid);
        if (row) {
          setSelectedProject(row);
        }
      }
    } catch (error) {
      console.error('Error fetching projects:', error);
      toast.error("Failed to load projects");
    } finally {
      setLoading(false);
    }
  }, [user?.id, hasProjectOwnerRole, isAdmin]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);
  const fetchProjectRevisions = useCallback(async () => {
    if (!selectedProject) return;
    setRevisionsLoading(true);
    try {
      const parentId = selectedProject.parent_project_id || selectedProject.id;
      const {
        data: allRevisions,
        error
      } = await supabase.from('projects').select('*').or(`parent_project_id.eq.${parentId},id.eq.${parentId}`).order('revision_number', {
        ascending: false
      });
      if (error) throw error;
      setProjectRevisions((allRevisions || []) as unknown as Project[]);
    } catch (error) {
      console.error('Error fetching project revisions:', error);
      toast.error("Failed to load project revisions");
    } finally {
      setRevisionsLoading(false);
    }
  }, [selectedProject]);

  useEffect(() => {
    if (selectedProject) {
      void fetchProjectRevisions();
    }
  }, [selectedProject, fetchProjectRevisions]);
  const handleProjectSelect = (projectId: string) => {
    const project = projects.find(p => p.id === projectId);
    setSelectedProject(project || null);
    setEditingProject(false);
    setEditedProject({});
  };
  const startProjectEdit = () => {
    if (selectedProject) {
      // Ensure category is an array when starting edit
      // Include estimated_total_time and typical_project_size
      setEditedProject({
        ...selectedProject,
        category: selectedProject.category || [],
        project_type: selectedProject.project_type || 'primary',
        estimated_total_time: selectedProject.estimated_total_time || null,
        typical_project_size: selectedProject.typical_project_size || null,
        budget_per_unit: (selectedProject as any).budget_per_unit || null,
        budget_per_typical_size: (selectedProject as any).budget_per_typical_size || null,
        is_popular: (selectedProject as any).is_popular ?? false,
        is_foundational: selectedProject.is_foundational === true,
        foundation_project_id: selectedProject.foundation_project_id ?? null,
      });
      setEditingProject(true);
    }
  };
  const saveProjectEdit = async () => {
    if (!selectedProject || !editedProject) return;
    try {
      // Only send editable database columns (not computed or joined fields)
      const updateData: any = {
        name: editedProject.name || selectedProject.name,
        description: editedProject.description !== undefined ? editedProject.description : selectedProject.description,
        category: editedProject.category || [],
        effort_level: editedProject.effort_level !== undefined ? editedProject.effort_level : selectedProject.effort_level,
        skill_level: editedProject.skill_level !== undefined ? editedProject.skill_level : selectedProject.skill_level,
        estimated_time: editedProject.estimated_time !== undefined ? editedProject.estimated_time : selectedProject.estimated_time,
        estimated_total_time: editedProject.estimated_total_time !== undefined ? editedProject.estimated_total_time : selectedProject.estimated_total_time,
        typical_project_size: editedProject.typical_project_size !== undefined ? editedProject.typical_project_size : selectedProject.typical_project_size,
        scaling_unit: editedProject.scaling_unit !== undefined ? editedProject.scaling_unit : selectedProject.scaling_unit,
        item_type: editedProject.item_type !== undefined ? editedProject.item_type : selectedProject.item_type,
        // Always include budget fields - use edited value if it exists, otherwise preserve existing
        budget_per_unit: (editedProject as any).hasOwnProperty('budget_per_unit')
          ? ((editedProject as any).budget_per_unit === '' ? null : (editedProject as any).budget_per_unit)
          : ((selectedProject as any).budget_per_unit ?? null),
        budget_per_typical_size: (editedProject as any).hasOwnProperty('budget_per_typical_size')
          ? ((editedProject as any).budget_per_typical_size === '' ? null : (editedProject as any).budget_per_typical_size)
          : ((selectedProject as any).budget_per_typical_size ?? null),
        project_type: editedProject.project_type || selectedProject.project_type || 'primary',
        updated_at: new Date().toISOString(),
        // Always include project_challenges - determine value below
        project_challenges: null
      };

      if ((editedProject as any).is_popular !== undefined) {
        updateData.is_popular = Boolean((editedProject as any).is_popular);
      }

      const nextIsFoundational =
        editedProject.is_foundational !== undefined
          ? Boolean(editedProject.is_foundational)
          : Boolean(selectedProject.is_foundational);
      const nextFoundationId =
        editedProject.foundation_project_id !== undefined
          ? editedProject.foundation_project_id
          : selectedProject.foundation_project_id ?? null;

      if (!selectedProject.is_standard) {
        updateData.is_foundational = nextIsFoundational;
      }

      const prevFoundationId = selectedProject.foundation_project_id ?? null;
      const effectiveFoundationId = nextIsFoundational ? null : (nextFoundationId ?? null);

      // Detach while the prior foundation_project_id is still on the row.
      if (!selectedProject.is_standard && prevFoundationId && !effectiveFoundationId) {
        const { error: detachError } = await supabase.rpc('detach_foundational_project', {
          p_child_project_id: selectedProject.id,
        });
        if (detachError) {
          throw detachError;
        }
      }

      // Apply is_foundational before attach so the child is eligible to link.
      if (
        !selectedProject.is_standard &&
        Boolean(selectedProject.is_foundational) !== nextIsFoundational
      ) {
        const { error: foundationalFlagError } = await supabase
          .from('projects')
          .update({ is_foundational: nextIsFoundational })
          .eq('id', selectedProject.id);
        if (foundationalFlagError) {
          throw foundationalFlagError;
        }
      }

      if (!selectedProject.is_standard && effectiveFoundationId && prevFoundationId !== effectiveFoundationId) {
        const { error: attachError } = await supabase.rpc('attach_foundational_project', {
          p_child_project_id: selectedProject.id,
          p_foundation_project_id: effectiveFoundationId,
        });
        if (attachError) {
          throw attachError;
        }
      }

      // Include visibility_status when edited; otherwise preserve existing or let default stand
      if ((editedProject as any).visibility_status !== undefined) {
        updateData.visibility_status = (editedProject as any).visibility_status;
      }
      if ((editedProject as any).release_date !== undefined) {
        updateData.release_date = (editedProject as any).release_date || null;
      }

      // Include images and cover_image - ALWAYS preserve existing values if not explicitly changed
      // ProjectImageManager updates these directly, but we should preserve them on save
      // Always include images (even if empty array) to preserve what's in the database
      if (editedProject.images !== undefined) {
        updateData.images = editedProject.images;
      } else if (selectedProject.images !== undefined) {
        // Preserve existing images array (even if empty)
        updateData.images = selectedProject.images || [];
      } else {
        // If not set, default to empty array to avoid null
        updateData.images = [];
      }
      
      // Always include cover_image if it exists
      if (editedProject.cover_image !== undefined) {
        updateData.cover_image = editedProject.cover_image;
      } else if (selectedProject.cover_image !== undefined && selectedProject.cover_image !== null) {
        updateData.cover_image = selectedProject.cover_image;
      }
      // If cover_image is null/undefined, don't include it in update (preserve existing)

      // Set project_challenges - ALWAYS include it in the update
      // If user edited it, use that value (even if empty string)
      // Otherwise preserve existing value
      if (editedProject.hasOwnProperty('project_challenges')) {
        // User has edited the field - preserve the exact value (even if empty string)
        updateData.project_challenges = editedProject.project_challenges ?? null;
      } else if (selectedProject.project_challenges !== undefined && selectedProject.project_challenges !== null) {
        // Preserve existing value if not being edited
        updateData.project_challenges = selectedProject.project_challenges;
      }

      const {
        error,
        data
      } = await supabase.from('projects').update(updateData).eq('id', selectedProject.id).select();
      
      if (error) {
        // If error is about project_challenges column not existing, try with old column name
        if (error.message && error.message.includes('project_challenges')) {
          const fallbackValue = updateData.project_challenges;
          delete updateData.project_challenges;
          if (fallbackValue !== undefined) {
            updateData.diy_length_challenges = fallbackValue;
          }
          
          const { error: retryError, data: retryData } = await supabase
            .from('projects')
            .update(updateData)
            .eq('id', selectedProject.id)
            .select();
          
          if (retryError) {
            console.error('❌ Save error (retry):', retryError);
            throw retryError;
          }
          
          // Clear edited state BEFORE refreshing to prevent showing unsaved data
          setEditingProject(false);
          setEditedProject({});
          
          // Refresh projects to show updated data
          await fetchProjects();
          
          // Re-fetch the specific project to ensure we have all fields
          // Map diy_length_challenges to project_challenges for consistency
          const { data: freshData, error: fetchError } = await supabase
            .from('projects')
            .select('*')
            .eq('id', selectedProject.id)
            .single();
          
          if (!fetchError && freshData) {
            // Map diy_length_challenges to project_challenges if needed
            const mappedData = {
              ...freshData,
              project_challenges: freshData.project_challenges ?? null
            };
            setSelectedProject(mappedData as unknown as Project);
                      } else if (retryData && retryData[0]) {
            // Fallback: map the retry data
            const mappedRetryData = {
              ...retryData[0],
              project_challenges: retryData[0].project_challenges ?? null
            };
            setSelectedProject(mappedRetryData as unknown as Project);
                      } else {
            toast.error("Project saved but failed to refresh. Please reload the page.");
          }
          return;
        }
        
        console.error('❌ Save error:', error);
        throw error;
      }
      
      // Clear edited state BEFORE refreshing to prevent showing unsaved data
      setEditingProject(false);
      setEditedProject({});

      // Refresh projects to show updated data
      await fetchProjects();

      // Update selectedProject with new data - ensure we get the latest from database
      // Re-fetch the specific project to ensure we have all fields including project_challenges
      const { data: freshData, error: fetchError } = await supabase
        .from('projects')
        .select('*')
        .eq('id', selectedProject.id)
        .single();
      
      if (!fetchError && freshData) {
        // Map diy_length_challenges to project_challenges for consistency
        const mappedData = {
          ...freshData,
          project_challenges: freshData.project_challenges ?? null
        };
        setSelectedProject(mappedData as unknown as Project);
              } else if (data && data[0]) {
        // Fallback to data from update response - map columns
        const mappedData = {
          ...data[0],
          project_challenges: data[0].project_challenges ?? null
        };
        setSelectedProject(mappedData as unknown as Project);
              } else {
        toast.error("Project saved but failed to refresh. Please reload the page.");
      }
    } catch (error) {
      console.error('Error updating project:', error);
      toast.error("Failed to update project");
      
      // On error, clear edited state and refresh from database to show actual state
      setEditingProject(false);
      setEditedProject({});
      
      // Re-fetch the project from database to ensure UI shows actual database state
      if (selectedProject) {
        const { data: freshData, error: fetchError } = await supabase
          .from('projects')
          .select('*')
          .eq('id', selectedProject.id)
          .single();
        
        if (!fetchError && freshData) {
          // Map diy_length_challenges to project_challenges for consistency
          const mappedData = {
            ...freshData,
            project_challenges: freshData.project_challenges ?? null
          };
          setSelectedProject(mappedData as unknown as Project);
        }
      }
    }
  };
  const cancelProjectEdit = async () => {
    setEditingProject(false);
    setEditedProject({});
    
    // Re-fetch the project from database to ensure UI shows actual database state
    if (selectedProject) {
      const { data: freshData, error: fetchError } = await supabase
        .from('projects')
        .select('*')
        .eq('id', selectedProject.id)
        .single();
      
      if (!fetchError && freshData) {
        // Map diy_length_challenges to project_challenges for consistency
        const mappedData = {
          ...freshData,
          project_challenges: freshData.project_challenges ?? null
        };
        setSelectedProject(mappedData as unknown as Project);
      }
    }
  };
  const handleStatusChange = async (revision: Project, status: 'beta-testing' | 'published') => {
    setSelectedRevision(revision);
    setNewStatus(status);

    // For revision 0, automatically set "Initial Release" and bypass dialog
    if (revision.revision_number === 0) {
      setReleaseNotes('Initial Release');
      // Call confirmStatusChange directly without opening dialog
      await confirmStatusChangeDirect(revision, status, 'Initial Release');
    } else {
      // For revision 2+, show dialog and require notes
      // Refresh revision data before opening dialog to ensure we have latest values
      try {
        const { data: refreshedRevision, error: refreshError } = await supabase
          .from('projects')
          .select('*')
          .eq('id', revision.id)
          .single();
        
        if (!refreshError && refreshedRevision) {
          setSelectedRevision(refreshedRevision as unknown as Project);
        }
      } catch (error) {
        console.warn('⚠️ Error refreshing revision data:', error);
      }
      
      setReleaseNotes('');
      setPublishDialogOpen(true);
    }
  };
  // Validation function for production release
  const validateProjectForProduction = (project: Project): { isValid: boolean; missingFields: string[] } => {
    const missingFields: string[] = [];
    const isValidField = (value: any): boolean => {
      if (value === null || value === undefined) return false;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        // Empty string is invalid
        if (trimmed === '') return false;
        // Allow "-", "N/A", "NA" as valid values (case insensitive)
        const upperTrimmed = trimmed.toUpperCase();
        if (['-', 'N/A', 'NA'].includes(upperTrimmed)) return true;
        // Any other non-empty string is valid
        return true;
      }
      if (typeof value === 'number') return true;
      if (Array.isArray(value)) return value.length > 0;
      return Boolean(value);
    };

    // Check all required project information fields
    // Use explicit property access to ensure we're checking the right fields
    if (!isValidField(project.name)) missingFields.push('Project Name');
    if (!isValidField(project.description)) missingFields.push('Description');
    
    // Category can be array or null
    const category = project.category;
    if (!category || (Array.isArray(category) && category.length === 0)) {
      missingFields.push('Category');
    }
    
    if (!isValidField(project.effort_level)) missingFields.push('Effort Level');
    if (!isValidField(project.skill_level)) missingFields.push('Skill Level');
    if (!isValidField(project.estimated_time)) missingFields.push('Estimated Time');
    if (!isValidField(project.scaling_unit)) missingFields.push('Scaling Unit');
    if (!isValidField(project.estimated_total_time)) missingFields.push('Estimated Total Time');
    
    // typical_project_size can be number or null
    if (project.typical_project_size === null || project.typical_project_size === undefined) {
      missingFields.push('Typical Project Size');
    }
    
    if (!isValidField(project.project_challenges)) missingFields.push('Project Challenges');
    
    // If scaling unit is "per item", item_type is required
    if (project.scaling_unit === 'per item' && !isValidField(project.item_type)) {
      missingFields.push('Item Type');
    }

    return {
      isValid: missingFields.length === 0,
      missingFields
    };
  };

  const confirmStatusChangeDirect = async (revision: Project, status: 'beta-testing' | 'published', notes: string) => {
    if (!notes.trim()) {
      console.error('❌ No release notes provided');
      toast.error("Release notes are required");
      return;
    }

    // Validate project fields before allowing production release (not for beta)
    if (status === 'published') {
      // Get the parent project for validation (revisions inherit from parent)
      let projectToValidate = revision;
      const parentId = revision.parent_project_id || revision.id;
      
      // If this is a revision (has parent_project_id), fetch the parent project for validation
      if (revision.parent_project_id) {
        try {
          const { data: parentProject, error: parentError } = await supabase
            .from('projects')
            .select('*')
            .eq('id', parentId)
            .single();
          
          if (!parentError && parentProject) {
            projectToValidate = parentProject as unknown as Project;
          } else {
            console.warn('⚠️ Could not fetch parent project, using revision data');
            // Fallback: refresh revision data
            const { data: refreshedRevision, error: refreshError } = await supabase
              .from('projects')
              .select('*')
              .eq('id', revision.id)
              .single();
            
            if (!refreshError && refreshedRevision) {
              projectToValidate = refreshedRevision as unknown as Project;
            }
          }
        } catch (error) {
          console.warn('⚠️ Error fetching parent project:', error);
          // Fallback: use revision data
          projectToValidate = revision;
        }
      } else {
        // This is the parent project itself, refresh it
        try {
          const { data: refreshedProject, error: refreshError } = await supabase
            .from('projects')
            .select('*')
            .eq('id', revision.id)
            .single();
          
          if (!refreshError && refreshedProject) {
            projectToValidate = refreshedProject as unknown as Project;
          }
        } catch (error) {
          console.warn('⚠️ Error refreshing project data:', error);
        }
      }
      
      const validation = validateProjectForProduction(projectToValidate);
      if (!validation.isValid) {
        console.error('❌ Project validation failed:', validation.missingFields);
        console.error('🔍 Project data used for validation:', {
          id: projectToValidate.id,
          name: projectToValidate.name,
          isParent: !revision.parent_project_id || projectToValidate.id === (revision.parent_project_id || revision.id),
          parent_project_id: revision.parent_project_id,
          description: projectToValidate.description,
          effort_level: projectToValidate.effort_level,
          skill_level: projectToValidate.skill_level,
          estimated_time: projectToValidate.estimated_time,
          scaling_unit: projectToValidate.scaling_unit,
          estimated_total_time: projectToValidate.estimated_total_time,
          typical_project_size: projectToValidate.typical_project_size,
          project_challenges: projectToValidate.project_challenges,
          category: projectToValidate.category
        });
        
        // Show detailed error notification with missing fields
        // Format message for better visibility - use alert as fallback to ensure user sees it
        const missingFieldsList = validation.missingFields.map(f => `• ${f}`).join('\n');
        const errorMessage = `Cannot publish to production.\n\nMissing ${validation.missingFields.length} required field(s):\n\n${missingFieldsList}\n\nPlease fill in all required fields in the Project Information section. You can use "-" or "N/A" if a field is not applicable.`;
        
        // Show alert to ensure user sees the error (toast might not be visible)
        alert(errorMessage);
        
        // Also show toast error for consistency
        toast.error(
          `Cannot publish to production. Missing ${validation.missingFields.length} required field(s). See alert for details.`,
          {
            duration: 10000
          }
        );
        
        // Also log to console for debugging
        console.error('❌ Production release validation failed:', {
          missingFields: validation.missingFields,
          projectId: projectToValidate.id,
          projectName: projectToValidate.name
        });
        
        return;
      }

      const brokenReferences = await loadBrokenRiskReferences(projectToValidate.id);
      if (brokenReferences.length > 0) {
        const details = brokenReferences
          .map((ref) => `${ref.step_title}: ${ref.item_kind} ${ref.item_id}`)
          .join('\n');
        alert(`Cannot publish. These risk references do not match the current step items:\n\n${details}`);
        toast.error('Cannot publish until every risk points at an item on its step.');
        return;
      }

      // Execution learning: surface SoK / open actuarial proposals before production publish
      {
        const templateId = projectToValidate.id;
        const {
          loadStepDurationHealth,
          listLearningProposals,
          publishEvidenceGate,
          auditDurationPriors,
        } = await import('@/utils/executionLearning');
        const learningProjectShape = {
          id: projectToValidate.id,
          name: projectToValidate.name,
          description: projectToValidate.description || '',
          createdAt: new Date(projectToValidate.created_at),
          updatedAt: new Date(projectToValidate.updated_at),
          publishStatus: projectToValidate.publish_status,
          category: projectToValidate.category ?? [],
          phases: (projectToValidate.phases as Phase[]) || [],
        } as AppContextProject;
        const [stats, openProposals] = await Promise.all([
          loadStepDurationHealth(templateId),
          listLearningProposals(templateId),
        ]);
        const gate = publishEvidenceGate(stats);
        const openCount = openProposals.filter((p) => p.status === 'open').length;
        const priorAudit = auditDurationPriors(learningProjectShape);
        if (!priorAudit.ok) {
          const proceedPriors = window.confirm(
            `Content priors incomplete: ${priorAudit.missingTimeEstimation.length} missing timeEstimation, ${priorAudit.zeroBandSteps.length} zero bands.\n\nReview in Project Management → Learning (Content priors). Publish anyway?`
          );
          if (!proceedPriors) return;
        }
        if (openCount > 0) {
          const proceed = window.confirm(
            `This project has ${openCount} open learning proposal(s). Review them in Project Management → Learning before publishing.\n\nPublish anyway?`
          );
          if (!proceed) return;
        } else if (gate.reasons.length > 0) {
          toast.message(gate.reasons.join(' '));
        }
      }
    }

    try {

      // When publishing, ensure revision_number semantics:
      // - Initial release starts at 0
      // - Each subsequent publish increments the highest published revision_number
      let nextRevisionNumber: number | undefined = undefined;

      if (status === 'published') {
        const parentId = revision.parent_project_id || revision.id;
        const {
          data: familyProjects,
          error: familyError
        } = await supabase
          .from('projects')
          .select('id, revision_number, publish_status, parent_project_id')
          .or(`parent_project_id.eq.${parentId},id.eq.${parentId}`);

        if (familyError) {
          console.error('❌ Error loading family projects for revision numbering:', familyError);
          throw familyError;
        }

        const publishedProjects = (familyProjects || []).filter(
          (p: any) => p.publish_status === 'published'
        );

        if (publishedProjects.length === 0) {
          nextRevisionNumber = 0;
        } else {
          const maxPublishedRevision = Math.max(
            ...publishedProjects.map((p: any) =>
              p.revision_number === null || p.revision_number === undefined
                ? 0
                : p.revision_number
            )
          );
          nextRevisionNumber = maxPublishedRevision + 1;
        }
      }

      const updatePayload: any = {
        publish_status: status,
        revision_notes: notes
      };

      if (nextRevisionNumber !== undefined) {
        updatePayload.revision_number = nextRevisionNumber;
      }

      const {
        error
      } = await supabase.from('projects').update(updatePayload).eq('id', revision.id);
      if (error) {
        console.error('❌ Supabase error:', error);
        throw error;
      }
            setPublishDialogOpen(false);
      setReleaseNotes('');
      fetchProjects();
      window.dispatchEvent(new CustomEvent('refetch-projects'));
      if (selectedProject) {
        fetchProjectRevisions();
      }
    } catch (error) {
      console.error('❌ Error updating project status:', error);
      toast.error("Failed to update project status");
    }
  };
  const confirmStatusChange = async () => {
    if (!selectedRevision) {
      console.error('❌ No selected revision');
      return;
    }
    if (!releaseNotes.trim()) {
      console.error('❌ No release notes provided');
      toast.error("Release notes are required");
      return;
    }
    // Use the direct function
    await confirmStatusChangeDirect(selectedRevision, newStatus, releaseNotes);
  };
  const createNewRevision = async () => {
    type ProjectRow = Database['public']['Tables']['projects']['Row'];
    type ProjectInsert = Database['public']['Tables']['projects']['Insert'];

    if (!selectedProject) {
      toast.error("No project selected");
      return;
    }

    const {
      data: fullSource,
      error: sourceFetchError,
    } = await supabase
      .from('projects')
      .select('*')
      .eq('id', selectedProject.id)
      .single();

    if (sourceFetchError || !fullSource) {
      toast.error(
        sourceFetchError?.message
          ? `Could not load source project: ${sourceFetchError.message}`
          : 'Could not load source project'
      );
      return;
    }

    const parentId = fullSource.parent_project_id ?? fullSource.id;
    const {
      data: revisionRows,
      error: revCountError,
    } = await supabase
      .from('projects')
      .select('revision_number')
      .or(`parent_project_id.eq.${parentId},id.eq.${parentId}`);

    if (revCountError) {
      toast.error(`Could not resolve revision number: ${revCountError.message}`);
      return;
    }

    const maxRevisionNumber =
      revisionRows && revisionRows.length > 0
        ? Math.max(...revisionRows.map((r) => r.revision_number ?? 0))
        : 0;
    const nextRevisionNumber = maxRevisionNumber + 1;

    const notesToUse = revisionNotes.trim();
    let newName: string;
    if (notesToUse) {
      newName = notesToUse;
    } else {
      const base =
        fullSource.name !== null && fullSource.name !== undefined
          ? String(fullSource.name).trim()
          : '';
      if (!base) {
        toast.error(
          'Cannot create revision: this project has no name in the database. Add revision notes or set a project name first.'
        );
        return;
      }
      newName = `${base} — Rev ${nextRevisionNumber}`;
    }

    const loadingToast = toast.loading("Creating revision...");
    const newRevisionId = crypto.randomUUID();
    try {
      // Omit columns we set explicitly — rest must not overwrite name/publish_status/etc.
      // (Spread order is not enough if the client omits undefined keys and rest carried null.)
      const {
        id: _omitId,
        created_at: _omitCa,
        updated_at: _omitUa,
        name: _omitName,
        parent_project_id: _omitParent,
        publish_status: _omitPub,
        revision_number: _omitRev,
        phases: _omitPhases,
        revision_notes: _omitNotes,
        ...rest
      } = fullSource as ProjectRow;

      const revisionName = String(newName).trim();
      if (!revisionName) {
        toast.dismiss(loadingToast);
        toast.error('Revision name resolved empty; add notes or fix the source project name.');
        return;
      }

      const insertRow: ProjectInsert = {
        ...rest,
        id: newRevisionId,
        name: revisionName,
        parent_project_id: parentId,
        publish_status: 'draft',
        revision_number: nextRevisionNumber,
        phases: [] as Json,
        revision_notes: null,
        // Do not inherit "current" from the source revision family member.
        is_current_version: false,
      };

      const payload = Object.fromEntries(
        Object.entries(insertRow).filter(([, v]) => v !== undefined)
      ) as ProjectInsert;

      const { error: insertError } = await supabase.from('projects').insert(payload);
      if (insertError) {
        console.error('Revision insert error:', insertError.message, insertError.code, insertError.details);
        throw insertError;
      }

      const { error: copyError } = await supabase.rpc('copy_draft_revision_workflow', {
        p_source_project_id: selectedProject.id,
        p_target_project_id: newRevisionId,
      });
      if (copyError) {
        console.error('copy_draft_revision_workflow error:', copyError.message, copyError.code, copyError.details);
        await supabase.from('projects').delete().eq('id', newRevisionId);
        throw copyError;
      }

      // Fetch the newly created revision with all related data
      const {
        data: newRevision,
        error: fetchError
      } = await supabase.from('projects').select(`
          id, 
          name, 
          phases, 
          description, 
          created_at, 
          updated_at, 
          publish_status,
          revision_number
        `).eq('id', newRevisionId).single();
      if (fetchError) {
        console.error('Error fetching new revision:', fetchError);
        throw fetchError;
      }

      // If phases are empty, try to rebuild (this should rarely happen as the function does this)
      if (!newRevision.phases || Array.isArray(newRevision.phases) && newRevision.phases.length === 0) {
        console.warn('⚠️ New revision has no phases, attempting to rebuild...');
        const {
          data: rebuiltPhases,
          error: rebuildError
        } = await supabase.rpc('rebuild_phases_json_from_project_phases', {
          p_project_id: newRevisionId
        });
        if (rebuildError) {
          console.error('Error rebuilding phases:', rebuildError);
        } else if (rebuiltPhases && Array.isArray(rebuiltPhases) && rebuiltPhases.length > 0) {
          // Update the revision with rebuilt phases
          await supabase.from('projects').update({
            phases: rebuiltPhases
          }).eq('id', newRevisionId);
        }
      }
      toast.dismiss(loadingToast);
            setCreateRevisionDialogOpen(false);
      setRevisionNotes('');

      // Refresh both lists to show the new revision
      await Promise.all([fetchProjects(), fetchProjectRevisions()]);
    } catch (error: any) {
      console.error('❌ Error creating revision:', error);
      toast.dismiss(loadingToast);
      const msg = error?.message ?? error?.details;
      if (
        error?.code === 'PGRST202' ||
        (typeof msg === 'string' && msg.includes('copy_draft_revision_workflow'))
      ) {
        toast.error(
          'Database is missing copy_draft_revision_workflow. In Supabase SQL editor, run supabase/migrations/20260912003000_fix_copy_draft_revision_deep_copy.sql from the repo, then retry.'
        );
      } else if (error?.code === '23502') {
        toast.error(
          'Could not insert the revision row (NOT NULL failed). If name is set in the app, check projects table triggers or RLS in Supabase.'
        );
      } else {
        toast.error(msg ? `Failed to create revision: ${msg}` : 'Failed to create revision');
      }
    }
  };
  /** Project families are shared with Toolio: removal is requested here and completes when Toolio approves. */
  const handleDeleteProjectClick = async (projectId: string, projectName: string) => {
    const { data, error } = await (supabase.from('projects' as any) as any)
      .select('id, parent_project_id, public_key')
      .eq('id', projectId)
      .single();
    if (error) {
      toast.error(`Could not load the project: ${error.message}`);
      return;
    }
    const rootId: string = data.parent_project_id ?? data.id;
    const root =
      rootId === data.id
        ? data
        : (await (supabase.from('projects' as any) as any).select('public_key').eq('id', rootId).single()).data;
    if (!root?.public_key) {
      toast.error('This project family has no shared key yet');
      return;
    }
    setRemovalTarget({ publicKey: root.public_key, name: projectName });
  };
  const deleteDraftRevision = async (revisionId: string, revisionNumber: number) => {
    if (revisionNumber === 0) {
      return;
    }
    if (!confirm(`Are you sure you want to delete this draft revision? This action cannot be undone.`)) {
      return;
    }
    try {
      // First try to delete related data
      const { data: phaseIds } = await supabase
        .from('project_phases')
        .select('id')
        .eq('project_id', revisionId);
      
      if (phaseIds && phaseIds.length > 0) {
        const { data: operations } = await supabase
          .from('phase_operations')
          .select('id')
          .in('phase_id', phaseIds.map(p => p.id));
        
        if (operations && operations.length > 0) {
          const operationIds = operations.map(op => op.id);
          await supabase.from('operation_steps').delete().in('operation_id', operationIds);
        }
        
        // Delete phase_operations
        await supabase
          .from('phase_operations')
          .delete()
          .in('phase_id', phaseIds.map(p => p.id));
      }

      // Now delete the project
      const {
        error
      } = await supabase.from('projects').delete().eq('id', revisionId);
      if (error) {
        console.error('Error deleting revision:', error);
        toast.error("Failed to delete revision");
        return;
      }
            // Refresh data without closing the window
      fetchProjects();
      if (selectedProject) {
        fetchProjectRevisions();
      }
    } catch (error) {
      console.error('Error deleting revision:', error);
      toast.error("Failed to delete revision");
    }
  };
  const resetRevisions = async () => {
    if (!selectedProject) {
      toast.error("No project selected");
      setResetRevisionsDialogOpen(false);
      return;
    }

    const loadingToast = toast.loading("Resetting revisions...");
    try {

      const { data: resetProjectId, error: resetError } = await supabase.rpc(
        'reset_project_revisions_preserve_latest',
        { p_project_id: selectedProject.id }
      );

      if (resetError) {
        console.error('❌ reset_project_revisions_preserve_latest error:', resetError);
        throw resetError;
      }

      if (!resetProjectId) {
        throw new Error('Reset revisions did not return a project id.');
      }

      await fetchProjects();

      const { data: updatedProject, error: selectError } = await supabase
        .from('projects')
        .select('*')
        .eq('id', resetProjectId)
        .single();

      if (selectError) {
        console.error('❌ Error fetching updated project:', selectError);
        throw selectError;
      }

      if (!updatedProject) {
        throw new Error('Updated project not found');
      }

      const mappedProject = {
        ...updatedProject,
        project_challenges: updatedProject.project_challenges ?? (updatedProject as any).diy_length_challenges ?? null,
        project_type: updatedProject.project_type || 'primary',
        images: updatedProject.images || [],
        cover_image: updatedProject.cover_image || null
      } as unknown as Project;

      setSelectedProject(mappedProject);
      await fetchProjectRevisions();

      toast.dismiss(loadingToast);
      setResetRevisionsDialogOpen(false);
      toast.success('Revisions reset. The latest revision is now the root project.');
    } catch (error: any) {
      console.error('❌ Error resetting revisions:', error);
      toast.dismiss(loadingToast);
      toast.error(`Failed to reset revisions: ${error.message || 'Unknown error'}`);
    }
  };
  const handleEditStandardProject = async () => {
    try {
      // Fetch standard project metadata
      const { data: standardProject, error: projectError } = await supabase
        .from('projects')
        .select('*')
        .eq('is_standard', true)
        .single();
      
      if (projectError) throw projectError;
      if (!standardProject) throw new Error('Standard Project not found');

      // Fetch phases from relational tables (NOT from JSONB)
      const { data: phasesData, error: phasesError } = await supabase
        .from('project_phases')
        .select(`
          id,
          name,
          description,
          position_rule,
          position_value,
          is_standard,
          is_linked,
          source_project_id,
          phase_operations (
            id,
            operation_name,
            operation_description,
            display_order,
            estimated_time,
            flow_type,
            operation_steps (
              id,
              step_title,
              description,
              display_order,
              materials,
              tools,
              outputs
            )
          )
        `)
        .eq('project_id', standardProject.id)
        .order('position_rule', { ascending: true })
        .order('position_value', { ascending: true, nullsFirst: false });

      if (phasesError) throw phasesError;

      // Transform relational data to frontend format
      const transformedPhases = (phasesData || []).map(phase => ({
        id: phase.id,
        name: phase.name,
        description: phase.description || '',
        isStandard: phase.is_standard || false,
        isLinked: phase.is_linked || false,
        sourceProjectId: phase.source_project_id,
        sourceProjectName: undefined,
        phaseOrderNumber: phase.position_rule === 'last' ? 'last'
          : (phase.position_rule === 'nth' && phase.position_value) ? phase.position_value
          : 999,
        operations: (phase.phase_operations || []).map((op: any) => ({
          id: op.id,
          name: op.operation_name,
          description: op.operation_description || '',
          estimatedTime: op.estimated_time || '',
          flowType: op.flow_type || 'prime',
          steps: (op.operation_steps || []).map((step: any) => ({
            id: step.id,
            step: step.step_title,
            description: step.description || '',
            contentType: 'text',
            content: '',
            materials: step.materials || [],
            tools: step.tools || [],
            outputs: step.outputs || []
          }))
        }))
      }));

      setCurrentProject({
        id: standardProject.id,
        name: standardProject.name,
        description: standardProject.description || '',
        createdAt: new Date(standardProject.created_at),
        updatedAt: new Date(standardProject.updated_at),
        publishStatus: 'draft' as const,
        phases: transformedPhases as any,
        isStandardTemplate: true,
        category: []
      });

      // Navigate to edit workflow view
      navigate('/', {
        state: {
          view: 'editWorkflow'
        }
      });
    } catch (error) {
      console.error('Error loading standard project:', error);
      toast.error("Failed to load Standard Project Foundation");
    }
  };
  const createProject = async () => {
    if (roleLoading) {
      toast.error('Still loading permissions. Please try again.');
      return;
    }

    if (!isAdmin && !hasProjectOwnerRole) {
      toast.error('Only administrators or project owners can create projects.');
      return;
    }

    if (!newProject.item.trim()) {
      toast.error("Item is required");
      return;
    }

    if (!newProject.action && !newProject.actionCustom.trim()) {
      toast.error("Action is required");
      return;
    }

    // Combine item and action into project name
    const actionValue = newProject.action === 'custom' ? newProject.actionCustom.trim() : newProject.action;
    const projectName = `${newProject.item.trim()} ${actionValue}`.trim();

    // Check for unique project name
    const normalizedName = projectName.toLowerCase().trim();
    const existingProject = projects.find(p => p.name.toLowerCase().trim() === normalizedName);
    if (existingProject) {
      toast.error("A project with this name already exists. Please choose a unique name.");
      return;
    }

    try {
      setIsCreatingProject(true);
      const projectId = await addProject({
        name: projectName,
        description: newProject.description || '',
        category: newProject.categories,
        effortLevel: (newProject.effort_level || 'Medium') as 'Low' | 'Medium' | 'High',
        skillLevel: (newProject.skill_level || 'Intermediate') as 'Beginner' | 'Intermediate' | 'Advanced',
        scalingUnit:
          (newProject.scaling_unit || undefined) as
            | 'per square feet'
            | 'per 10x10 room'
            | 'per linear feet'
            | 'per cubic yard'
            | 'per item'
            | undefined,
        projectChallenges: undefined,
        projectType: newProject.project_type === 'secondary' ? 'Secondary' : 'Primary',
        phases: [],
      });

      if (!projectId) {
        toast.error('Could not create project.');
        return;
      }

      await fetchProjects();

      const { data: createdRow, error: fetchCreatedError } = await supabase
        .from('projects')
        .select('*')
        .eq('id', projectId)
        .maybeSingle();

      if (fetchCreatedError) {
        throw new Error(fetchCreatedError.message);
      }
      if (!createdRow) {
        throw new Error(`Created project "${projectName}" was not returned from the database`);
      }

      const createdProject = {
        ...createdRow,
        project_challenges:
          (createdRow as { project_challenges?: string | null }).project_challenges ??
          (createdRow as { diy_length_challenges?: string | null }).diy_length_challenges ??
          null,
        project_type: (createdRow as { project_type?: string | null }).project_type || 'primary',
      } as unknown as Project;

      setSelectedProject(createdProject);
      setCurrentProject(unifiedTemplateRowToContextProject(createdProject));

            setCreateProjectDialogOpen(false);
      setNewProject({
        item: '',
        action: '',
        actionCustom: '',
        description: '',
        categories: [],
        effort_level: 'Medium',
        skill_level: 'Intermediate',
        scaling_unit: '',
        item_type: '',
        project_type: 'primary'
      });
    } catch (error) {
      console.error('Error creating project:', error);
      toast.error(`Failed to create project: ${error instanceof Error ? error.message : 'Unknown error'}`);
    } finally {
      setIsCreatingProject(false);
    }
  };
  const getStatusBadge = (status: string, isCurrentVersion: boolean) => {
    const baseClasses = "font-medium";
    const currentIndicator = isCurrentVersion ? " (Current)" : "";
    switch (status) {
      case 'published':
        return <Badge className={`${baseClasses} bg-success/15 text-success`}>
          <CheckCircle className="w-3 h-3 mr-1" />
          Published{currentIndicator}
        </Badge>;
      case 'beta':
        return <Badge className={`${baseClasses} bg-info/15 text-info`}>
          <Eye className="w-3 h-3 mr-1" />
          Beta{currentIndicator}
        </Badge>;
      case 'draft':
        return <Badge className={`${baseClasses} bg-warning-soft/15 text-warning-soft`}>
          <Clock className="w-3 h-3 mr-1" />
          Draft{currentIndicator}
        </Badge>;
      case 'archived':
        return <Badge className={`${baseClasses} bg-muted text-foreground`}>
          <Archive className="w-3 h-3 mr-1" />
          Archived
        </Badge>;
      default:
        return <Badge variant="outline">{status}{currentIndicator}</Badge>;
    }
  };
  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Never';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  /** Below `lg`: date only; `lg` and up: date + time (Workflow Editor / revisions tab). */
  const workflowRevisionDate = (dateString: string | null) => {
    if (!dateString) {
      return 'Never';
    }
    return (
      <>
        <span className="lg:hidden">
          {new Date(dateString).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })}
        </span>
        <span className="hidden lg:inline">{formatDate(dateString)}</span>
      </>
    );
  };
  return <>
      <div className="space-y-6 h-full flex flex-col min-h-0">
        <Card className="flex-1 flex flex-col min-h-0">
          <CardHeader className="flex-shrink-0">
            <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <CardTitle className="flex min-w-0 items-center gap-2">
                <Settings className="h-5 w-5 shrink-0" />
                Project Management
              </CardTitle>
              <div className="flex min-w-0 flex-wrap items-center gap-1 xl:justify-end xl:gap-2">
                {isAdmin && (
                  <Button
                    onClick={handleEditStandardProject}
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 gap-1 px-2 text-xs xl:h-9 xl:gap-2 xl:px-3 xl:text-sm"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
                    Edit Standard
                  </Button>
                )}
                <Button
                  onClick={() => setPlanningGuideOpen(true)}
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 gap-1 px-2 text-xs xl:h-9 xl:gap-2 xl:px-3 xl:text-sm"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
                  Planning Guide
                </Button>
                {aiProjectGeneratorEnabled && (
                  <Button
                    onClick={() => setAiProjectGeneratorOpen(true)}
                    variant="outline"
                    size="sm"
                    className="hidden h-8 shrink-0 gap-1 px-2 text-xs lg:flex xl:h-9 xl:gap-2 xl:px-3 xl:text-sm"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
                    AI Generator
                  </Button>
                )}
                {onOpenAnalytics && (
                  <Button
                    onClick={onOpenAnalytics}
                    variant="outline"
                    size="sm"
                    className="h-8 shrink-0 gap-1 px-2 text-xs xl:h-9 xl:gap-2 xl:px-3 xl:text-sm"
                  >
                    <BarChart3 className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" />
                    <span className="xl:hidden">Analytics</span>
                    <span className="hidden xl:inline">Project Analytics</span>
                  </Button>
                )}
                <Button
                  onClick={fetchProjects}
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 shrink-0 xl:h-9 xl:w-9"
                  title="Refresh"
                >
                  <RefreshCw className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col min-h-0 enhanced-scroll">
            {/* Project Selector */}
            <div className="flex flex-col sm:flex-row gap-4 mb-6">
              <div className="flex-1">
                <Label htmlFor="project-select">Select Project</Label>
                <Select value={selectedProject?.id || ''} onValueChange={handleProjectSelect}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a project to manage..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72 overflow-y-auto">
                    <div className="p-2 border-b">
                      <Input placeholder="Search projects..." value={projectSearch} onChange={e => setProjectSearch(e.target.value)} className="h-8" onClick={e => e.stopPropagation()} />
                    </div>
                    {projects.filter(project => {
                      const isNotManualTemplate = project.id !== '00000000-0000-0000-0000-000000000000';
                      // Hide standard foundation using is_standard field instead of hardcoded ID
                      const isNotStandardProject = !(project as any).is_standard && project.id !== '00000000-0000-0000-0000-000000000001';
                      const matchesSearch = project.name.toLowerCase().includes(projectSearch.toLowerCase());
                      return isNotManualTemplate && isNotStandardProject && matchesSearch;
                    }).sort((a, b) => a.name.localeCompare(b.name)).map(project => <SelectItem key={project.id} value={project.id}>
                        <span>{project.name}</span>
                      </SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                onClick={() => setCreateProjectDialogOpen(true)}
                className="flex items-center gap-2 self-end"
                disabled={roleLoading || !isAdmin}
              >
                <Plus className="w-4 h-4" />
                New Project
              </Button>
            </div>

            {selectedProject && <div className="space-y-6">
                {/* Project Details Section */}
                <Tabs value={activeView} onValueChange={value => setActiveView(value as any)} className="w-full">
                  <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1">
                    <TabsTrigger value="details" className="whitespace-normal px-2 py-2 text-center text-xs leading-tight sm:px-3 sm:text-sm">
                      <span className="hidden min-[340px]:inline">Project Details</span>
                      <span className="inline min-[340px]:hidden">Details</span>
                    </TabsTrigger>
                    <TabsTrigger value="revisions" className="whitespace-normal px-2 py-2 text-center text-xs leading-tight sm:px-3 sm:text-sm">
                      <span className="hidden min-[340px]:inline">Workflow Editor</span>
                      <span className="inline min-[340px]:hidden">Workflow</span>
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="details" className="mt-6">
                    <Card>
                      <CardHeader>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <CardTitle className="text-base sm:text-lg">Project Information</CardTitle>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              className="flex items-center gap-1.5"
                              disabled={!selectedProject}
                              onClick={() => setProjectVisualizerOpen(true)}
                            >
                              <LayoutGrid className="h-4 w-4" />
                              Project Visualizer
                            </Button>
                            {editingProject ? <>
                                <Button onClick={saveProjectEdit} size="icon" variant="outline">
                                  <Save className="w-4 h-4" />
                                </Button>
                                <Button onClick={cancelProjectEdit} variant="outline" size="icon">
                                  <X className="w-4 h-4" />
                                </Button>
                              </> : <>
                                <Button onClick={startProjectEdit} className="flex items-center gap-1">
                                  <Edit className="w-4 h-4" />
                                  Edit Project
                                </Button>
                                <Button onClick={() => handleDeleteProjectClick(selectedProject.id, selectedProject.name)} variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </>}
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label className="text-sm">Project Name</Label>
                            {editingProject ? <Input value={editedProject.name || ''} onChange={e => setEditedProject(prev => ({
                          ...prev,
                          name: e.target.value
                        }))} className="text-sm" /> : <div className="space-y-2">
                                <div className="p-2 bg-muted rounded text-sm">{selectedProject.name}</div>
                                {selectedProject.phases && Array.isArray(selectedProject.phases)}
                              </div>}
                          </div>
                          
                          <div className="space-y-1">
                            <Label className="text-sm">Status</Label>
                            <div className="p-2 text-sm">
                              {(() => {
                                if (!projectRevisions || projectRevisions.length === 0) return 'No revisions';
                                const latestRevision = projectRevisions.reduce((latest, current) =>
                                  current.revision_number > latest.revision_number ? current : latest
                                , projectRevisions[0]);
                                
                                const visibility = (latestRevision as any).visibility_status as 'default' | 'coming-soon' | 'hidden' | undefined;
                                let statusText: string;
                                if (visibility === 'hidden') {
                                  statusText = 'Hidden';
                                } else if (visibility === 'coming-soon') {
                                  statusText = 'Coming Soon';
                                } else {
                                  switch (latestRevision.publish_status) {
                                    case 'published':
                                      statusText = 'Production';
                                      break;
                                    case 'beta-testing':
                                      statusText = 'Beta';
                                      break;
                                    case 'draft':
                                      statusText = 'Draft';
                                      break;
                                    default:
                                      statusText = 'Archived';
                                  }
                                }
                                
                                return `Revision ${latestRevision.revision_number} - ${statusText}`;
                              })()}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Visibility</Label>
                            {editingProject ? (
                              <Select
                                value={
                                  (editedProject as any).visibility_status ||
                                  (selectedProject as any).visibility_status ||
                                  'default'
                                }
                                onValueChange={(value) =>
                                  setEditedProject((prev) => ({
                                    ...prev,
                                    visibility_status: value as 'default' | 'coming-soon' | 'hidden',
                                  }))
                                }
                              >
                                <SelectTrigger className="text-sm">
                                  <SelectValue placeholder="Select visibility" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="default">Default (use publish status)</SelectItem>
                                  <SelectItem value="coming-soon">Coming Soon (catalog teaser)</SelectItem>
                                  <SelectItem value="hidden">Hidden from Catalog</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <div className="p-2 bg-muted rounded text-sm">
                                {(() => {
                                  const v =
                                    (selectedProject as any).visibility_status || 'default';
                                  if (v === 'coming-soon') return 'Coming Soon (catalog teaser)';
                                  if (v === 'hidden') return 'Hidden from Catalog';
                                  return 'Default (uses publish status)';
                                })()}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Popular?</Label>
                            {editingProject ? (
                              <Select
                                value={String(Boolean((editedProject as any).is_popular))}
                                onValueChange={(value) =>
                                  setEditedProject((prev) => ({
                                    ...prev,
                                    is_popular: value === 'true',
                                  }))
                                }
                              >
                                <SelectTrigger className="text-sm">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="false">No</SelectItem>
                                  <SelectItem value="true">Yes</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <div className="p-2 bg-muted rounded text-sm">
                                {(selectedProject as any).is_popular ? 'Yes' : 'No'}
                              </div>
                            )}
                          </div>

                          {((editingProject ? (editedProject as any).visibility_status : (selectedProject as any).visibility_status) === 'coming-soon') && (
                            <div className="space-y-1">
                              <Label className="text-sm">Release date</Label>
                              {editingProject ? (
                                <Input
                                  type="date"
                                  className="text-sm"
                                  value={(editedProject as any).release_date ?? (selectedProject as any).release_date ?? ''}
                                  onChange={(e) =>
                                    setEditedProject((prev) => ({
                                      ...prev,
                                      release_date: e.target.value || null,
                                    }))
                                  }
                                />
                              ) : (
                                <div className="p-2 bg-muted rounded text-sm">
                                  {(selectedProject as any).release_date
                                    ? new Date((selectedProject as any).release_date).toLocaleDateString()
                                    : 'Not set'}
                                </div>
                              )}
                            </div>
                          )}

                          <div className="space-y-1">
                            <Label className="text-sm">Categories</Label>
                            {editingProject ? <Popover>
                                <PopoverTrigger asChild>
                                  <Button variant="outline" className="h-10 w-full justify-between gap-2 px-3 py-0 text-sm">
                                    <span className="min-w-0 flex-1 truncate text-left">
                                      {(() => {
                                        const categories = editedProject.category || [];
                                        if (categories.length === 0) return 'Select categories...';
                                        // Show first category, and count if more
                                        if (categories.length === 1) return categories[0];
                                        return `${categories[0]}${categories.length > 1 ? ` +${categories.length - 1} more` : ''}`;
                                      })()}
                                    </span>
                                    <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                                  </Button>
                                </PopoverTrigger>
                              <PopoverContent
                                className="z-[100] flex w-[min(18rem,calc(50vw-1rem))] max-w-[min(18rem,calc(50vw-1rem))] flex-col overflow-hidden p-0"
                                align="start"
                                side="bottom"
                                sideOffset={4}
                                collisionPadding={8}
                              >
                                <div
                                  className="max-h-[min(20rem,50dvh)] min-h-0 space-y-1.5 overflow-y-scroll overscroll-y-contain p-3 [-webkit-overflow-scrolling:touch]"
                                  onWheel={(e) => e.stopPropagation()}
                                >
                                  {projectCategories.map(cat => (
                                    <div key={cat} className="flex min-w-0 items-start gap-2">
                                      <Checkbox
                                        id={`edit-cat-${cat}`}
                                        className="mt-0.5 shrink-0"
                                        checked={editedProject.category?.includes(cat) || false}
                                        onCheckedChange={checked => {
                                          const currentCategories = editedProject.category || [];
                                          const newCategories = checked ? [...currentCategories, cat] : currentCategories.filter(c => c !== cat);
                                          setEditedProject(prev => ({
                                            ...prev,
                                            category: newCategories
                                          }));
                                        }}
                                      />
                                      <label htmlFor={`edit-cat-${cat}`} className="min-w-0 flex-1 cursor-pointer text-sm leading-snug break-words">
                                        {cat}
                                      </label>
                                    </div>
                                  ))}
                                </div>
                              </PopoverContent>
                              </Popover> : <div className="p-2 bg-muted rounded text-sm break-words">
                                {(() => {
                                  const categories = selectedProject.category || [];
                                  if (categories.length === 0) return 'Not specified';
                                  if (categories.length === 1) return categories[0];
                                  return `${categories[0]}${categories.length > 1 ? ` +${categories.length - 1} more` : ''}`;
                                })()}
                              </div>}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <Label className="text-sm">Project Type</Label>
                              <ProjectTypeTooltip />
                            </div>
                            {editingProject ? (
                              <Select value={editedProject.project_type || 'primary'} onValueChange={value => setEditedProject(prev => ({
                                ...prev,
                                project_type: value as 'primary' | 'secondary'
                              }))}>
                                <SelectTrigger className="text-sm">
                                  <SelectValue placeholder="Select project type" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="primary">Primary</SelectItem>
                                  <SelectItem value="secondary">Secondary</SelectItem>
                                </SelectContent>
                              </Select>
                            ) : (
                              <div className="p-2 bg-muted rounded text-sm">
                                {selectedProject.project_type === 'secondary' ? 'Secondary' : 'Primary'}
                              </div>
                            )}
                          </div>

                          {!selectedProject.is_standard && (
                            <>
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <Label className="text-sm">Foundational project</Label>
                                  <TooltipProvider delayDuration={100}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span tabIndex={0} className="inline-flex items-center justify-center rounded-full p-1 cursor-help text-muted-foreground hover:text-foreground">
                                          <Info className="w-4 h-4" />
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent className="max-w-xs text-xs">
                                        <p className="font-semibold mb-1">Trade foundation</p>
                                        <p>
                                          Foundational templates (e.g. Tile Flooring Installation) own shared phases and operations.
                                          Other catalog projects can build on them and show/hide inherited operations.
                                        </p>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                </div>
                                {editingProject ? (
                                  <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                                    <span className="text-sm text-muted-foreground">
                                      {(editedProject.is_foundational ?? selectedProject.is_foundational)
                                        ? 'This project is a trade foundation'
                                        : 'Mark as trade foundation'}
                                    </span>
                                    <Switch
                                      checked={Boolean(editedProject.is_foundational ?? selectedProject.is_foundational)}
                                      onCheckedChange={(checked) =>
                                        setEditedProject((prev) => ({
                                          ...prev,
                                          is_foundational: checked,
                                          foundation_project_id: checked ? null : prev.foundation_project_id,
                                        }))
                                      }
                                    />
                                  </div>
                                ) : (
                                  <div className="p-2 bg-muted rounded text-sm">
                                    {selectedProject.is_foundational ? 'Yes' : 'No'}
                                  </div>
                                )}
                              </div>

                              {!(editedProject.is_foundational ?? selectedProject.is_foundational) && (
                                <div className="space-y-1">
                                  <Label className="text-sm">Built on foundational project</Label>
                                  {editingProject ? (
                                    <Select
                                      value={
                                        (editedProject.foundation_project_id ??
                                          selectedProject.foundation_project_id ??
                                          '__none__') as string
                                      }
                                      onValueChange={(value) =>
                                        setEditedProject((prev) => ({
                                          ...prev,
                                          foundation_project_id: value === '__none__' ? null : value,
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="text-sm">
                                        <SelectValue placeholder="None" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__none__">None</SelectItem>
                                        {projects
                                          .filter(
                                            (p) =>
                                              p.is_foundational &&
                                              !p.is_standard &&
                                              p.id !== selectedProject.id &&
                                              p.id !== selectedProject.parent_project_id
                                          )
                                          .map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                              {p.name}
                                            </SelectItem>
                                          ))}
                                      </SelectContent>
                                    </Select>
                                  ) : (
                                    <div className="p-2 bg-muted rounded text-sm">
                                      {(() => {
                                        const fid = selectedProject.foundation_project_id;
                                        if (!fid) return 'None';
                                        const named = projects.find((p) => p.id === fid);
                                        return named?.name || fid;
                                      })()}
                                    </div>
                                  )}
                                </div>
                              )}
                            </>
                          )}

                          <div className="space-y-1">
                            <Label className="text-sm">Effort Level</Label>
                            {editingProject ? <Select value={editedProject.effort_level || ''} onValueChange={value => setEditedProject(prev => ({
                          ...prev,
                          effort_level: value
                        }))}>
                                <SelectTrigger className="text-sm">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Low">Low</SelectItem>
                                  <SelectItem value="Medium">Medium</SelectItem>
                                  <SelectItem value="High">High</SelectItem>
                                </SelectContent>
                              </Select> : <div className="p-2 bg-muted rounded capitalize text-sm">{selectedProject.effort_level || 'Not specified'}</div>}
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Skill Level</Label>
                            {editingProject ? <Select value={editedProject.skill_level || ''} onValueChange={value => setEditedProject(prev => ({
                          ...prev,
                          skill_level: value
                        }))}>
                                <SelectTrigger className="text-sm">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Beginner">Beginner</SelectItem>
                                  <SelectItem value="Intermediate">Intermediate</SelectItem>
                                  <SelectItem value="Advanced">Advanced</SelectItem>
                                </SelectContent>
                              </Select> : <div className="p-2 bg-muted rounded capitalize text-sm">{selectedProject.skill_level || 'Not specified'}</div>}
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Estimated Time</Label>
                            {editingProject ? <Input value={editedProject.estimated_time || ''} onChange={e => setEditedProject(prev => ({
                          ...prev,
                          estimated_time: e.target.value
                        }))} className="text-sm" placeholder="e.g., 0.5-1 hours per sqft" /> : <div className="p-2 bg-muted rounded text-sm">{selectedProject.estimated_time || 'Not specified'}</div>}
                            <p className="text-xs text-muted-foreground">Time per scaling unit</p>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Scaling Unit</Label>
                            {editingProject ? <Select value={editedProject.scaling_unit || ''} onValueChange={value => setEditedProject(prev => ({
                          ...prev,
                          scaling_unit: value
                        }))}>
                                <SelectTrigger className="text-sm">
                                  <SelectValue placeholder="Select scaling unit" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="per square feet">per square feet</SelectItem>
                                  <SelectItem value="per 10x10 room">per 10x10 room</SelectItem>
                                  <SelectItem value="per linear feet">per linear feet</SelectItem>
                                  <SelectItem value="per cubic yard">per cubic yard</SelectItem>
                                  <SelectItem value="per item">per item</SelectItem>
                                </SelectContent>
                              </Select> : <div className="p-2 bg-muted rounded text-sm">{selectedProject.scaling_unit || 'Not specified'}</div>}
                          </div>

                          {/* Estimated Total Time and Typical Project Size */}
                          <div className="space-y-1">
                            <Label className="text-sm">Estimated Total Time</Label>
                            {editingProject ? <Input value={editedProject.estimated_total_time || ''} onChange={e => setEditedProject(prev => ({
                          ...prev,
                          estimated_total_time: e.target.value
                        }))} className="text-sm" placeholder="e.g., 40-60 hours" /> : <div className="p-2 bg-muted rounded text-sm">{selectedProject.estimated_total_time || 'Not specified'}</div>}
                            <p className="text-xs text-muted-foreground">Total time for typical project size</p>
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Typical Project Size</Label>
                            {editingProject ? <Input type="number" value={editedProject.typical_project_size || ''} onChange={e => setEditedProject(prev => ({
                          ...prev,
                          typical_project_size: e.target.value ? parseFloat(e.target.value) : null
                        }))} className="text-sm" placeholder="e.g., 100" /> : <div className="p-2 bg-muted rounded text-sm">{selectedProject.typical_project_size || 'Not specified'}</div>}
                            <p className="text-xs text-muted-foreground">Size used for estimated total time</p>
                          </div>

                          {(editingProject ? editedProject.scaling_unit : selectedProject.scaling_unit) === 'per item' && (
                            <div className="space-y-1">
                              <Label className="text-sm">Item Type</Label>
                              {editingProject ? <Input value={editedProject.item_type || ''} onChange={e => setEditedProject(prev => ({
                                ...prev,
                                item_type: e.target.value
                              }))} className="text-sm" placeholder="e.g., Door, Window, Fixture" /> : <div className="p-2 bg-muted rounded text-sm">{selectedProject.item_type || 'Not specified'}</div>}
                            </div>
                          )}

                          {/* Budget Estimate Section */}
                          <div className="space-y-1">
                            <Label className="text-sm">Budget Per Unit</Label>
                            {editingProject ? (
                              <>
                                <Input value={(editedProject as any).budget_per_unit || ''} onChange={e => setEditedProject(prev => ({
                                  ...prev,
                                  budget_per_unit: e.target.value
                                } as any))} className="text-sm" placeholder="e.g., 5.00" />
                                <p className="text-xs text-muted-foreground">Estimated cost per scaling unit (Budget in $USD)</p>
                              </>
                            ) : (
                              <div className="p-2 bg-muted rounded text-sm">${(selectedProject as any).budget_per_unit || 'Not specified'}</div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <Label className="text-sm">Budget Per Typical Project Size</Label>
                            {editingProject ? (
                              <>
                                <Input value={(editedProject as any).budget_per_typical_size || ''} onChange={e => setEditedProject(prev => ({
                                  ...prev,
                                  budget_per_typical_size: e.target.value
                                } as any))} className="text-sm" placeholder="e.g., 500.00" />
                                <p className="text-xs text-muted-foreground">Total estimated cost for typical project size (Budget in $USD)</p>
                              </>
                            ) : (
                              <div className="p-2 bg-muted rounded text-sm">${(selectedProject as any).budget_per_typical_size || 'Not specified'}</div>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-sm">Description</Label>
                          {editingProject ? <Textarea value={editedProject.description || ''} onChange={e => setEditedProject(prev => ({
                        ...prev,
                        description: e.target.value
                      }))} rows={3} className="text-sm" /> : <div className="p-2 bg-muted rounded min-h-[60px] text-sm">
                              {selectedProject.description || 'No description provided'}
                            </div>}
                        </div>

                         <div className="space-y-1">
                           <Label className="text-sm">Project Challenges</Label>
                           {editingProject ? <Textarea value={editedProject.project_challenges || ''} onChange={e => setEditedProject(prev => ({
                        ...prev,
                        project_challenges: e.target.value
                      }))} rows={3} className="text-sm" placeholder="Describe any project challenges or considerations..." /> : <div className="p-2 bg-muted rounded min-h-[60px] text-sm">
                               {selectedProject.project_challenges || 'No project challenges specified'}
                             </div>}
                         </div>

                         {/* Time Estimate Section */}
                         <Separator className="my-4" />
                         <div className="space-y-4">
                           <div className="flex items-center gap-2">
                             <Label className="text-sm font-semibold">Time Estimate</Label>
                             <TooltipProvider delayDuration={100}>
                               <Tooltip>
                                 <TooltipTrigger asChild>
                                   <Info className="w-3 h-3 text-muted-foreground cursor-help" />
                                 </TooltipTrigger>
                                 <TooltipContent className="max-w-xs text-xs">
                                   <div className="space-y-1">
                                     <p className="font-semibold">Time Estimate Ranges:</p>
                                     <p>• <strong>Medium</strong> = Expected / average time</p>
                                     <p>• <strong>Low</strong> = 10th percentile (best case)</p>
                                     <p>• <strong>High</strong> = 90th percentile (worst case)</p>
                                   </div>
                                 </TooltipContent>
                               </Tooltip>
                             </TooltipProvider>
                           </div>

                           {/* Calculated Fields */}
                           {projectTimeEstimate && (() => {
                             const timeEstimate = projectTimeEstimate;
                             const scalingUnitDisplay = formatScalingUnit(selectedProject.scaling_unit);
                             const typicalSize = selectedProject.typical_project_size;
                             
                             // Helper function to format time
                             const formatTime = (hours: number): string => {
                               if (hours < 1) {
                                 const minutes = Math.round(hours * 60);
                                 return `${minutes}min`;
                               } else if (hours < 24) {
                                 const h = Math.floor(hours);
                                 const m = Math.round((hours - h) * 60);
                                 return m > 0 ? `${h}h ${m}m` : `${h}h`;
                               } else {
                                 const days = Math.floor(hours / 24);
                                 const remainingHours = Math.round(hours % 24);
                                 return remainingHours > 0 ? `${days}d ${remainingHours}h` : `${days}d`;
                               }
                             };
                             
                             // Helper function to format time per unit
                             const formatTimePerUnit = (hours: number): string => {
                               if (hours < 1/60) {
                                 const seconds = Math.round(hours * 3600);
                                 return `${seconds}sec`;
                               } else if (hours < 1) {
                                 const minutes = Math.round(hours * 60);
                                 return `${minutes}min`;
                               } else {
                                 const h = Math.floor(hours);
                                 const m = Math.round((hours - h) * 60);
                                 return m > 0 ? `${h}h ${m}m` : `${h}h`;
                               }
                             };
                             
                             // Calculate total time for typical project size (only if typical size is set)
                             const totalTimeForTypicalSize = typicalSize && typicalSize > 0 ? {
                               low: (timeEstimate.scaledTimePerUnit.low * typicalSize) + timeEstimate.fixedTime.low,
                               medium: (timeEstimate.scaledTimePerUnit.medium * typicalSize) + timeEstimate.fixedTime.medium,
                               high: (timeEstimate.scaledTimePerUnit.high * typicalSize) + timeEstimate.fixedTime.high
                             } : null;
                             
                             return (
                               <div className="space-y-3">
                                 <Label className="text-xs font-medium">Calculated from Workflow Steps</Label>
                                 
                                 {/* Main Project Time Estimates */}
                                 <div className="p-3 border rounded-md bg-background">
                                   <div className="space-y-3">
                                     <div className="text-xs font-medium text-muted-foreground">Main Project</div>
                                     
                                     {/* Total Time per Scaling Unit + Fixed Time */}
                                     {((timeEstimate.scaledTimePerUnit.low > 0 || timeEstimate.scaledTimePerUnit.medium > 0 || timeEstimate.scaledTimePerUnit.high > 0) || 
                                       (timeEstimate.fixedTime.low > 0 || timeEstimate.fixedTime.medium > 0 || timeEstimate.fixedTime.high > 0)) && (
                                       <div className="space-y-1">
                                         <Label className="text-xs">Total Time per {scalingUnitDisplay} + Fixed Time</Label>
                                         <div className="grid grid-cols-3 gap-2 text-xs">
                                           <div className="p-2 bg-success/10 rounded border border-success/40">
                                             <div className="text-success font-medium">Low</div>
                                             <div className="text-success font-semibold text-[10px] leading-tight">
                                               {timeEstimate.scaledTimePerUnit.low > 0 && (
                                                 <div>{formatTimePerUnit(timeEstimate.scaledTimePerUnit.low)} per {scalingUnitDisplay}</div>
                                               )}
                                               {timeEstimate.fixedTime.low > 0 && (
                                                 <div className={timeEstimate.scaledTimePerUnit.low > 0 ? 'mt-1' : ''}>
                                                   {timeEstimate.scaledTimePerUnit.low > 0 ? '+' : ''} {formatTime(timeEstimate.fixedTime.low)}
                                                 </div>
                                               )}
                                               {timeEstimate.scaledTimePerUnit.low === 0 && timeEstimate.fixedTime.low === 0 && '0'}
                                             </div>
                                           </div>
                                           <div className="p-2 bg-info/10 rounded border border-info/40">
                                             <div className="text-info font-medium">Medium</div>
                                             <div className="text-info font-semibold text-[10px] leading-tight">
                                               {timeEstimate.scaledTimePerUnit.medium > 0 && (
                                                 <div>{formatTimePerUnit(timeEstimate.scaledTimePerUnit.medium)} per {scalingUnitDisplay}</div>
                                               )}
                                               {timeEstimate.fixedTime.medium > 0 && (
                                                 <div className={timeEstimate.scaledTimePerUnit.medium > 0 ? 'mt-1' : ''}>
                                                   {timeEstimate.scaledTimePerUnit.medium > 0 ? '+' : ''} {formatTime(timeEstimate.fixedTime.medium)}
                                                 </div>
                                               )}
                                               {timeEstimate.scaledTimePerUnit.medium === 0 && timeEstimate.fixedTime.medium === 0 && '0'}
                                             </div>
                                           </div>
                                           <div className="p-2 bg-destructive-soft/10 rounded border border-destructive-soft/40">
                                             <div className="text-destructive-soft font-medium">High</div>
                                             <div className="text-destructive-soft font-semibold text-[10px] leading-tight">
                                               {timeEstimate.scaledTimePerUnit.high > 0 && (
                                                 <div>{formatTimePerUnit(timeEstimate.scaledTimePerUnit.high)} per {scalingUnitDisplay}</div>
                                               )}
                                               {timeEstimate.fixedTime.high > 0 && (
                                                 <div className={timeEstimate.scaledTimePerUnit.high > 0 ? 'mt-1' : ''}>
                                                   {timeEstimate.scaledTimePerUnit.high > 0 ? '+' : ''} {formatTime(timeEstimate.fixedTime.high)}
                                                 </div>
                                               )}
                                               {timeEstimate.scaledTimePerUnit.high === 0 && timeEstimate.fixedTime.high === 0 && '0'}
                                             </div>
                                           </div>
                                         </div>
                                       </div>
                                     )}
                                     
                                     {/* Total Time for Typical Project Size */}
                                     {totalTimeForTypicalSize && typicalSize && typicalSize > 0 && (
                                       <div className="space-y-1">
                                         <Label className="text-xs">Total Time for Typical Project Size ({typicalSize} {scalingUnitDisplay})</Label>
                                         <div className="grid grid-cols-3 gap-2 text-xs">
                                           <div className="p-2 bg-success/10 rounded border border-success/40">
                                             <div className="text-success font-medium">Low</div>
                                             <div className="text-success font-semibold">
                                               {formatTime(totalTimeForTypicalSize.low)}
                                             </div>
                                           </div>
                                           <div className="p-2 bg-info/10 rounded border border-info/40">
                                             <div className="text-info font-medium">Medium</div>
                                             <div className="text-info font-semibold">
                                               {formatTime(totalTimeForTypicalSize.medium)}
                                             </div>
                                           </div>
                                           <div className="p-2 bg-destructive-soft/10 rounded border border-destructive-soft/40">
                                             <div className="text-destructive-soft font-medium">High</div>
                                             <div className="text-destructive-soft font-semibold">
                                               {formatTime(totalTimeForTypicalSize.high)}
                                             </div>
                                           </div>
                                         </div>
                                       </div>
                                     )}
                                   </div>
                                 </div>

                                 {/* Incorporated Phases */}
                                 {timeEstimate.incorporatedPhases.length > 0 && (
                                   <div className="space-y-2">
                                     <Label className="text-xs font-medium">Incorporated Phases</Label>
                                     <div className="space-y-2">
                                       {timeEstimate.incorporatedPhases.map((phase, index) => {
                                         const phaseScalingUnit = formatScalingUnit(phase.scalingUnit);
                                         return (
                                           <div key={index} className="p-3 border rounded-md bg-background">
                                             <div className="text-xs font-medium mb-2">
                                               {phase.phaseName}
                                               {phase.sourceProjectName && (
                                                 <span className="text-muted-foreground ml-1">
                                                   (from {phase.sourceProjectName})
                                                 </span>
                                               )}
                                             </div>
                                             
                                             {/* Fixed Time for Incorporated Phase */}
                                             {(phase.fixedTime.low > 0 || phase.fixedTime.medium > 0 || phase.fixedTime.high > 0) && (
                                               <div className="space-y-1 mb-2">
                                                 <Label className="text-xs">Fixed Time (hours)</Label>
                                                 <div className="grid grid-cols-3 gap-2 text-xs">
                                                   <div className="p-2 bg-success/10 rounded border border-success/40">
                                                     <div className="text-success font-medium">Low</div>
                                                     <div className="text-success font-semibold">{phase.fixedTime.low.toFixed(1)}</div>
                                                   </div>
                                                   <div className="p-2 bg-info/10 rounded border border-info/40">
                                                     <div className="text-info font-medium">Medium</div>
                                                     <div className="text-info font-semibold">{phase.fixedTime.medium.toFixed(1)}</div>
                                                   </div>
                                                   <div className="p-2 bg-destructive-soft/10 rounded border border-destructive-soft/40">
                                                     <div className="text-destructive-soft font-medium">High</div>
                                                     <div className="text-destructive-soft font-semibold">{phase.fixedTime.high.toFixed(1)}</div>
                                                   </div>
                                                 </div>
                                               </div>
                                             )}
                                             
                                             {/* Scaled Time Per Unit for Incorporated Phase */}
                                             {(phase.scaledTimePerUnit.low > 0 || phase.scaledTimePerUnit.medium > 0 || phase.scaledTimePerUnit.high > 0) && (
                                               <div className="space-y-1">
                                                 <Label className="text-xs">Time per {phaseScalingUnit} (hours)</Label>
                                                 <div className="grid grid-cols-3 gap-2 text-xs">
                                                   <div className="p-2 bg-success/10 rounded border border-success/40">
                                                     <div className="text-success font-medium">Low</div>
                                                     <div className="text-success font-semibold">{phase.scaledTimePerUnit.low.toFixed(2)}</div>
                                                   </div>
                                                   <div className="p-2 bg-info/10 rounded border border-info/40">
                                                     <div className="text-info font-medium">Medium</div>
                                                     <div className="text-info font-semibold">{phase.scaledTimePerUnit.medium.toFixed(2)}</div>
                                                   </div>
                                                   <div className="p-2 bg-destructive-soft/10 rounded border border-destructive-soft/40">
                                                     <div className="text-destructive-soft font-medium">High</div>
                                                     <div className="text-destructive-soft font-semibold">{phase.scaledTimePerUnit.high.toFixed(2)}</div>
                                                   </div>
                                                 </div>
                                               </div>
                                             )}
                                           </div>
                                         );
                                       })}
                                     </div>
                                   </div>
                                 )}
                               </div>
                             );
                           })()}
                         </div>

                          {/* Image Management Section */}
                          <div className="space-y-3">
                            <Label className="text-sm font-semibold">Project Images</Label>
                            {/* Cover preview: 50% width, 4:3 aspect to match project catalog card */}
                            {(() => {
                              const coverUrl = selectedProject.cover_image || selectedProject.images?.[0];
                              return coverUrl ? (
                                <div className="space-y-1">
                                  <span className="text-xs text-muted-foreground">Cover (as shown in catalog)</span>
                                  <div className="w-full max-w-[50%] aspect-[4/3] overflow-hidden rounded-lg border bg-muted">
                                    <img
                                      src={coverUrl}
                                      alt="Cover"
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                </div>
                              ) : null;
                            })()}
                            {editingProject ? <ProjectImageManager projectId={selectedProject.id} onImageUpdated={async () => {
                        // Refresh project data
                        await fetchProjects();
                        // Also refresh the selected project to show updated images
                        if (selectedProject) {
                          const { data, error } = await supabase
                            .from('projects')
                            .select('*')
                            .eq('id', selectedProject.id)
                            .single();
                          if (!error && data) {
                            const updatedProject = {
                              ...data,
                              project_challenges: data.project_challenges ?? (data as any).diy_length_challenges ?? null,
                              project_type: data.project_type || 'primary',
                              images: data.images || [],
                              cover_image: data.cover_image || null
                            } as unknown as Project;
                            setSelectedProject(updatedProject);
                            // Also update editedProject to preserve images when saving
                            setEditedProject(prev => ({
                              ...prev,
                              images: updatedProject.images,
                              cover_image: updatedProject.cover_image
                            }));
                          }
                        }
                      }} /> : <div>
                                {selectedProject.images && selectedProject.images.length > 0 ? <div className="space-y-2">
                                    <div className="text-xs text-muted-foreground">
                                      {selectedProject.images.length} image{selectedProject.images.length !== 1 ? 's' : ''} uploaded
                                    </div>
                                    <div className="grid grid-cols-3 md:grid-cols-4 gap-2">
                                      {selectedProject.images.map((img: string, idx: number) => <div key={idx} className="relative border rounded-lg overflow-hidden aspect-[2/1]">
                                          <img src={img} alt={`Project image ${idx + 1}`} className="w-full h-full object-cover" />
                                          {selectedProject.cover_image === img && <Badge className="absolute top-1 left-1 bg-primary text-xs">
                                              Cover
                                            </Badge>}
                                        </div>)}
                                    </div>
                                  </div> : <div className="p-4 bg-muted rounded text-sm text-muted-foreground">
                                    No images uploaded
                                  </div>}
                              </div>}
                          </div>

                         <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-muted-foreground">
                          <div>
                            <span className="font-medium">Created:</span> {formatDate(selectedProject.created_at)}
                          </div>
                          <div>
                            <span className="font-medium">Updated:</span> {formatDate(selectedProject.updated_at)}
                          </div>
                          {selectedProject.published_at && <div>
                              <span className="font-medium">Published:</span> {formatDate(selectedProject.published_at)}
                            </div>}
                        </div>
                      </CardContent>
                    </Card>
                  </TabsContent>

                  <TabsContent value="revisions" className="mt-6">
                    <Card>
                      <CardHeader>
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <CardTitle className="text-base sm:text-lg">Workflow Editor</CardTitle>
                          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                            <Button onClick={async () => {
                          
                          if (!selectedProject) {
                            toast.error("No project selected");
                            return;
                          }

                          // Determine the next revision number
                          // Get all revisions for this project family
                          const parentId = selectedProject.parent_project_id || selectedProject.id;
                          const allRevisions = projectRevisions.length > 0 
                            ? projectRevisions 
                            : (selectedProject.revision_number !== null && selectedProject.revision_number !== undefined 
                                ? [selectedProject] 
                                : []);
                          
                          const maxRevisionNumber = allRevisions.length > 0
                            ? Math.max(...allRevisions.map(r => (r.revision_number ?? 0)))
                            : 0;
                          const nextRevisionNumber = maxRevisionNumber + 1;

                          // Always show dialog for new revisions; revision numbering is handled on publish
                          setRevisionNotes('');
                          setCreateRevisionDialogOpen(true);
                        }} variant="outline" className="flex w-full items-center justify-center gap-2 sm:w-auto">
                              <GitBranch className="h-4 w-4 shrink-0" />
                              <span className="truncate">Create Revision</span>
                            </Button>
                            <Button onClick={() => setResetRevisionsDialogOpen(true)} variant="outline" className="flex w-full items-center justify-center gap-2 sm:w-auto">
                              <RefreshCw className="h-4 w-4 shrink-0" />
                              <span className="truncate">Reset Revisions</span>
                            </Button>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        {revisionsLoading ? <div className="flex items-center justify-center py-8">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                          </div> : <div className="space-y-4">
                            {projectRevisions.map(revision => <Card key={revision.id} className="border-l-4 border-l-primary/20">
                                <CardContent className="pt-4">
                                      <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-3 mb-2">
                                        <h4 className="font-medium">Revision {revision.revision_number}</h4>
                                        {getStatusBadge(
                                          revision.publish_status,
                                          revision.revision_number === Math.max(...projectRevisions.map(r => r.revision_number))
                                        )}
                                      </div>
                                      
                                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-muted-foreground mb-3">
                                        <div>
                                          <span className="font-medium">Created:</span>{' '}
                                          {workflowRevisionDate(revision.created_at)}
                                        </div>
                                        {revision.beta_released_at && <div>
                                            <span className="font-medium">Beta Release:</span>{' '}
                                            {workflowRevisionDate(revision.beta_released_at)}
                                          </div>}
                                        {revision.published_at && <div>
                                            <span className="font-medium">Published:</span>{' '}
                                            {workflowRevisionDate(revision.published_at)}
                                          </div>}
                                        {revision.archived_at && <div>
                                            <span className="font-medium">Archived:</span>{' '}
                                            {workflowRevisionDate(revision.archived_at)}
                                          </div>}
                                      </div>

                                      {revision.revision_notes && <div className="mb-2">
                                          <span className="font-medium text-sm">Revision Notes:</span>
                                          <p className="text-sm text-muted-foreground mt-1">{revision.revision_notes}</p>
                                        </div>}
                                    </div>

                     <div className="mt-3 flex w-full flex-col gap-2 sm:ml-4 sm:mt-0 sm:w-auto">
                      {revision.publish_status === 'draft' && (
                        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-3">
                        <Button size="sm" variant="outline" onClick={() => {
                                // Parse phases
                                let parsedPhases = [];
                                try {
                                  let phases = revision.phases;
                                  if (typeof phases === 'string') {
                                    phases = JSON.parse(phases);
                                  }
                                  if (typeof phases === 'string') {
                                    console.warn('Phases double-encoded in UnifiedProjectManagement');
                                    phases = JSON.parse(phases);
                                  }
                                  parsedPhases = phases || [];
                                } catch (e) {
                                  console.error('Failed to parse phases for revision:', revision.id, e);
                                  parsedPhases = [];
                                }
                                setCurrentProject({
                                  id: revision.id,
                                  name: revision.name,
                                  description: revision.description || '',
                                  createdAt: new Date(revision.created_at),
                                  updatedAt: new Date(revision.updated_at),
                                  publishStatus: revision.publish_status as 'draft' | 'published' | 'beta-testing' | 'archived',
                                  visibilityStatus: (revision as any).visibility_status as 'default' | 'coming-soon' | 'hidden' | undefined,
                                  phases: parsedPhases,
                                  category: Array.isArray(revision.category) ? revision.category : (revision.category ? [revision.category] : [])
                                });

                                // Open workflow editor
                                if (onEditWorkflow) {
                                  onEditWorkflow();
                                }
                              }} className="flex min-h-9 w-full items-center justify-center gap-1 px-2 text-xs sm:min-h-0 sm:min-w-0">
                          <Edit className="h-3.5 w-3.5 shrink-0" />
                          Edit Workflow
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openProcessMapForProject(revision);
                          }}
                          className="flex min-h-9 w-full items-center justify-center gap-1 px-2 text-xs sm:min-h-0"
                        >
                          <Network className="hidden h-3.5 w-3.5 shrink-0 lg:block" />
                          Process Map
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            openPfmeaForProjectId(revision.id);
                          }}
                          className="flex min-h-9 w-full items-center justify-center gap-1 px-2 text-xs sm:min-h-0"
                        >
                          <Shield className="h-3.5 w-3.5 shrink-0" />
                          PFMEA
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void openLearningForProject(revision);
                          }}
                          className="flex min-h-9 w-full items-center justify-center gap-1 px-2 text-xs sm:min-h-0"
                        >
                          <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                          Learning
                        </Button>
                        </div>
                      )}
                                      {revision.publish_status === 'draft' && <>
                                          <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
                                          <Button size="sm" variant="outline" onClick={e => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleStatusChange(revision, 'beta-testing');
                                }} className="flex items-center gap-1">
                                            <ArrowRight className="w-3 h-3" />
                                            Release Beta
                                          </Button>
                                           <Button size="sm" onClick={e => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleStatusChange(revision, 'published');
                                }} className="flex items-center justify-center gap-1 px-2 text-xs whitespace-nowrap">
                                             <ArrowRight className="w-3 h-3" />
                                             Release to Production
                                           </Button>
                                          </div>
                                           {revision.revision_number > 0 && (
                                             <div className="flex justify-end pt-1">
                                               <Button
                                                 type="button"
                                                 size="icon"
                                                 variant="ghost"
                                                 className="h-8 w-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                                 aria-label="Delete draft revision"
                                                 onClick={() => deleteDraftRevision(revision.id, revision.revision_number)}
                                               >
                                                 <Trash2 className="h-4 w-4" />
                                               </Button>
                                             </div>
                                           )}
                                        </>}
                                      {revision.publish_status === 'beta-testing' && <Button size="sm" onClick={e => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleStatusChange(revision, 'published');
                              }} className="flex items-center gap-1">
                                           <ArrowRight className="w-3 h-3" />
                                           Release to Production
                                         </Button>}
                                    </div>
                                  </div>
                                </CardContent>
                              </Card>)}
                          </div>}
                      </CardContent>
                    </Card>
                  </TabsContent>
                </Tabs>
              </div>}

            {!selectedProject && !loading && <div className="text-center py-12 text-muted-foreground">
                <Settings className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <h3 className="text-lg font-medium mb-2">No Project Selected</h3>
                <p>Select a project from the dropdown above to view and edit its details, or create a new project.</p>
              </div>}
          </CardContent>
        </Card>
      </div>

      {/* Publish Confirmation Dialog */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-warning-soft" />
              Confirm {newStatus === 'beta-testing' ? 'Beta Release' : 'Publication'}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {newStatus === 'beta-testing' ? 'This will release the project to beta testing. Beta projects are visible to users but marked as experimental.' : 'This will publish the project for all users. This action will archive all previous versions.'}
            </p>
            
            {newStatus === 'published' && selectedRevision && (() => {
              // For validation in dialog, check parent project if revision has one
              // Revisions inherit project information from the parent project
              let projectForValidation = selectedRevision;
              if (selectedRevision.parent_project_id) {
                // Find parent project in revisions list
                const parentProject = projectRevisions.find(p => p.id === selectedRevision.parent_project_id);
                if (parentProject) {
                  projectForValidation = parentProject;
                } else if (selectedProject && (selectedProject.id === selectedRevision.parent_project_id || !selectedProject.parent_project_id)) {
                  // Parent not in list, use selectedProject (which should be the parent)
                  projectForValidation = selectedProject;
                }
              }
              const validation = validateProjectForProduction(projectForValidation);
              if (!validation.isValid) {
                return (
                  <div className="p-3 bg-destructive-soft/10 border border-destructive-soft/40 rounded-md">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-5 h-5 text-destructive-soft flex-shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-destructive-soft mb-2">
                          Missing Required Fields ({validation.missingFields.length})
                        </p>
                        <ul className="text-xs text-destructive-soft space-y-1 list-disc list-inside">
                          {validation.missingFields.map(field => (
                            <li key={field}>{field}</li>
                          ))}
                        </ul>
                        <p className="text-xs text-destructive-soft mt-2">
                          Please fill in all required fields in the Project Information section before publishing.
                        </p>
                      </div>
                    </div>
                  </div>
                );
              }
              return null;
            })()}
            
            <div className="space-y-2">
              <Label htmlFor="release-notes">Release Notes *</Label>
              <Textarea id="release-notes" placeholder={`Describe what's new in this ${newStatus} release...`} value={releaseNotes} onChange={e => setReleaseNotes(e.target.value)} rows={4} />
              <p className="text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => {
                    setPlanningGuideInitialTab('publishing-checklist');
                    setPlanningGuideOpen(true);
                  }}
                  className="text-primary hover:underline font-medium"
                >
                  View publishing checklist
                </button>
                {' '}before releasing.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setPublishDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={e => {
              e.preventDefault();
              e.stopPropagation();
              confirmStatusChange();
            }} disabled={!releaseNotes.trim() || (newStatus === 'published' && selectedRevision && (() => {
              // For validation, check parent project if revision has one
              // Revisions inherit project information from the parent project
              let projectForValidation = selectedRevision;
              if (selectedRevision.parent_project_id) {
                const parentProject = projectRevisions.find(p => p.id === selectedRevision.parent_project_id);
                if (parentProject) {
                  projectForValidation = parentProject;
                } else if (selectedProject && (selectedProject.id === selectedRevision.parent_project_id || !selectedProject.parent_project_id)) {
                  projectForValidation = selectedProject;
                }
              }
              return !validateProjectForProduction(projectForValidation).isValid;
            })())} className={newStatus === 'published' ? 'bg-success hover:bg-success' : ''}>
                {newStatus === 'beta-testing' ? 'Release to Beta' : 'Publish'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Revision Dialog */}
      <Dialog open={createRevisionDialogOpen} onOpenChange={open => {
      setCreateRevisionDialogOpen(open);
    }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitBranch className="w-5 h-5" />
              Create New Revision
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Create a new draft revision based on the current project. The new revision will start in draft status.
            </p>
            
            <div className="space-y-2">
              <Label htmlFor="revision-notes">Revision Notes (Optional)</Label>
              <Textarea id="revision-notes" placeholder="Describe the purpose of this revision (optional - can be added later on release)..." value={revisionNotes} onChange={e => setRevisionNotes(e.target.value)} rows={3} />
              <p className="text-xs text-muted-foreground">
                Revision notes are optional for draft creation. They will be required when releasing to beta or production.{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPlanningGuideInitialTab('publishing-checklist');
                    setPlanningGuideOpen(true);
                  }}
                  className="text-primary hover:underline font-medium"
                >
                  View publishing checklist
                </button>
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => {
                setCreateRevisionDialogOpen(false);
                setRevisionNotes('');
              }}>
                Cancel
              </Button>
              <Button onClick={async () => {
              await createNewRevision();
              // Dialog will be closed in createNewRevision on success
            }}>
                Create Draft Revision
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reset Revisions Warning Dialog */}
      <Dialog open={resetRevisionsDialogOpen} onOpenChange={setResetRevisionsDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-destructive" />
              Reset Revisions
            </DialogTitle>
            <p className="text-sm text-muted-foreground">
              This will collapse this project&apos;s revision history down to a single draft version while preserving the latest content.
            </p>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">Warning: This action cannot be undone!</p>
              <p className="text-sm text-muted-foreground">
                This will:
              </p>
              <ul className="text-sm text-muted-foreground list-disc list-inside space-y-1 ml-2">
                <li>Delete all archived and old revisions</li>
                <li>Set the latest version (draft, beta, or published) back to draft</li>
                <li>Reset the revision number to 1</li>
                <li>Remove all revision history</li>
              </ul>
              <p className="text-sm text-muted-foreground mt-3">
                <strong>Note:</strong> The content of the latest revision will be preserved. Only the revision history will be cleared.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setResetRevisionsDialogOpen(false)}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={async () => {
                await resetRevisions();
                // Dialog will be closed in resetRevisions on success
              }}>
                Reset Revisions
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Create Project Dialog */}
      <Dialog open={createProjectDialogOpen} onOpenChange={setCreateProjectDialogOpen}>
        <DialogContent className="flex h-[min(92dvh,40rem)] max-h-[92dvh] w-full max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[min(90dvh,44rem)] sm:max-w-lg md:max-w-xl">
          <DialogHeader className="shrink-0 space-y-1 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Plus className="h-5 w-5 shrink-0" />
              Create New Project
            </DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 sm:px-6 sm:py-4">
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Project Name: Item + Action. e.g. "Tile Flooring Installation"
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 sm:items-end">
                <div className="space-y-2">
                  <Label htmlFor="project-item" className="h-5 flex items-center">Item *</Label>
                  <Input 
                    id="project-item" 
                    placeholder="e.g., Tile Flooring" 
                    value={newProject.item || ''} 
                    onChange={e => setNewProject(prev => ({
                      ...prev,
                      item: e.target.value
                    }))} 
                    className="h-10"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2 h-5">
                    <Label htmlFor="project-action" className="flex items-center">Action *</Label>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="w-4 h-4 flex items-center justify-center text-muted-foreground hover:text-foreground rounded-full"
                            aria-label="Action selection guide"
                          >
                            <Info className="w-3 h-3" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-xs text-xs">
                          <ul className="list-disc list-inside space-y-1">
                            <li>If removal + installation: use "Replacement"</li>
                            <li>If new install only: use "Installation"</li>
                            <li>If maintenance or fix: use "Repair"</li>
                            <li>If liquid/slurry, non-cosmetic: use "Application"</li>
                            <li>If cosmetic: use "Painting", "Refinishing", "Finishing", "Staining", etc.</li>
                          </ul>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <div className="flex gap-2">
                    <Select
                      value={newProject.action ? newProject.action : undefined}
                      onValueChange={(value) =>
                        setNewProject((prev) => ({
                          ...prev,
                          action: value,
                        }))
                      }
                    >
                      <SelectTrigger className="flex-1 h-10">
                        <SelectValue placeholder="Select action..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Application">Application</SelectItem>
                        <SelectItem value="Repair">Repair</SelectItem>
                        <SelectItem value="Installation">Installation</SelectItem>
                        <SelectItem value="Painting">Painting</SelectItem>
                        <SelectItem value="Finishing">Finishing</SelectItem>
                        <SelectItem value="Refinishing">Refinishing</SelectItem>
                        <SelectItem value="Staining">Staining</SelectItem>
                        <SelectItem value="Replacement">Replacement</SelectItem>
                        <SelectItem value="custom">Custom...</SelectItem>
                      </SelectContent>
                    </Select>
                    {newProject.action === 'custom' && (
                      <Input
                        placeholder="Enter custom action"
                        value={newProject.actionCustom || ''}
                        onChange={e => setNewProject(prev => ({
                          ...prev,
                          actionCustom: e.target.value
                        }))}
                        className="flex-1 h-10"
                      />
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-description">Description</Label>
              <Textarea id="project-description" placeholder="Describe the project..." value={newProject.description || ''} onChange={e => setNewProject(prev => ({
              ...prev,
              description: e.target.value
            }))} rows={3} />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
              <div className="space-y-2">
                <Label htmlFor="project-categories">Categories</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className="h-10 w-full justify-between gap-2 px-3 py-0">
                      <span className="min-w-0 flex-1 truncate text-left text-sm">
                        {newProject.categories.length > 0 
                          ? (newProject.categories.length <= 2 
                              ? newProject.categories.join(', ')
                              : `${newProject.categories.slice(0, 2).join(', ')} +${newProject.categories.length - 2} more`)
                          : 'Select categories...'}
                      </span>
                      <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="z-[100] flex w-[min(18rem,calc(50vw-1rem))] max-w-[min(18rem,calc(50vw-1rem))] flex-col overflow-hidden p-0"
                    align="start"
                    side="bottom"
                    sideOffset={4}
                    collisionPadding={8}
                  >
                    <div
                      className="max-h-[min(20rem,50dvh)] min-h-0 space-y-1.5 overflow-y-scroll overscroll-y-contain p-3 [-webkit-overflow-scrolling:touch]"
                      onWheel={(e) => e.stopPropagation()}
                    >
                      {projectCategories.map(cat => (
                        <div key={cat} className="flex min-w-0 items-start gap-2">
                          <Checkbox
                            id={`new-cat-${cat}`}
                            className="mt-0.5 shrink-0"
                            checked={newProject.categories.includes(cat)}
                            onCheckedChange={checked => {
                              const newCategories = checked ? [...newProject.categories, cat] : newProject.categories.filter(c => c !== cat);
                              setNewProject(prev => ({
                                ...prev,
                                categories: newCategories
                              }));
                            }}
                          />
                          <label htmlFor={`new-cat-${cat}`} className="min-w-0 flex-1 cursor-pointer text-sm leading-snug break-words">
                            {cat}
                          </label>
                        </div>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Label>Project Type</Label>
                  <ProjectTypeTooltip />
                </div>
                <Select value={newProject.project_type} onValueChange={value => setNewProject(prev => ({
                  ...prev,
                  project_type: value as 'primary' | 'secondary'
                }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="primary">Primary</SelectItem>
                    <SelectItem value="secondary">Secondary</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
              <div className="space-y-2">
                <Label htmlFor="project-effort">Effort Level</Label>
                <Select value={newProject.effort_level || 'Medium'} onValueChange={value => setNewProject(prev => ({
                  ...prev,
                  effort_level: value
                }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Low">Low</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="High">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="project-skill">Skill Level</Label>
                <Select value={newProject.skill_level || 'Intermediate'} onValueChange={value => setNewProject(prev => ({
                  ...prev,
                  skill_level: value
                }))}>
                  <SelectTrigger className="w-full min-w-[220px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="min-w-[220px]">
                    <SelectItem value="Beginner">Beginner</SelectItem>
                    <SelectItem value="Intermediate">Intermediate</SelectItem>
                    <SelectItem value="Advanced">Advanced</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="project-scaling">Scaling Unit</Label>
              <Select
                value={newProject.scaling_unit ? newProject.scaling_unit : undefined}
                onValueChange={(value) =>
                  setNewProject((prev) => ({
                    ...prev,
                    scaling_unit: value,
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select scaling unit" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="per square feet">per square feet</SelectItem>
                  <SelectItem value="per 10x10 room">per 10x10 room</SelectItem>
                  <SelectItem value="per linear feet">per linear feet</SelectItem>
                  <SelectItem value="per cubic yard">per cubic yard</SelectItem>
                  <SelectItem value="per item">per item</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {newProject.scaling_unit === 'per item' && (
              <div className="space-y-2">
                <Label htmlFor="project-item-type">Item Type</Label>
                <Input id="project-item-type" placeholder="e.g., Door, Window, Fixture" value={newProject.item_type || ''} onChange={e => setNewProject(prev => ({
                  ...prev,
                  item_type: e.target.value
                }))} />
              </div>
            )}

          </div>
          <div className="shrink-0 border-t bg-background px-4 py-3 sm:px-6">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setCreateProjectDialogOpen(false)} disabled={isCreatingProject} className="w-full sm:w-auto">
                Cancel
              </Button>
              <Button
                type="button"
                onClick={createProject}
                disabled={
                  isCreatingProject ||
                  roleLoading ||
                  (!isAdmin && !hasProjectOwnerRole) ||
                  !newProject.item?.trim() ||
                  (!newProject.action && !newProject.actionCustom?.trim())
                }
                className="w-full sm:w-auto"
              >
                {isCreatingProject ? 'Creating...' : 'Create Project'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* AI Project Generator Dialog */}
      {aiProjectGeneratorEnabled && (
        <AIProjectGenerator
          open={aiProjectGeneratorOpen}
          onOpenChange={setAiProjectGeneratorOpen}
          onProjectCreated={(projectId) => {
                      fetchProjects();
          }}
        />
      )}

      <PlanningGuideWindow
        open={planningGuideOpen}
        onOpenChange={(open) => {
          setPlanningGuideOpen(open);
          if (!open) setPlanningGuideInitialTab(null);
        }}
        initialTab={planningGuideInitialTab ?? undefined}
      />

      <ProjectVisualizerDialog
        open={projectVisualizerOpen}
        onOpenChange={setProjectVisualizerOpen}
        projectId={selectedProject?.id ?? null}
        projectName={selectedProject?.name ?? ''}
        phases={selectedProject?.phases ?? null}
        typicalProjectSize={selectedProject?.typical_project_size ?? null}
        scalingUnit={selectedProject?.scaling_unit ?? null}
      />

      {/* Learning — duration health, proposals, content priors */}
      <Dialog
        open={learningOpen}
        onOpenChange={(open) => {
          setLearningOpen(open);
          if (!open) setLearningProject(null);
        }}
      >
        <DialogContent
          className={cn(
            'relative fixed inset-0 z-50 flex h-[100dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-background p-0 shadow-none overflow-hidden md:top-16 md:h-[calc(100dvh-4rem)] md:max-h-[calc(100dvh-4rem)]',
            '[&>button]:hidden',
          )}
        >
          <DialogHeader className="px-2 md:px-4 py-1.5 md:py-2 border-b flex-shrink-0 bg-background">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="text-lg md:text-xl font-bold">
                Learning{learningProject?.name ? ` · ${learningProject.name}` : ''}
              </DialogTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setLearningOpen(false)}
                className="h-7 px-2 text-[9px] md:text-xs"
              >
                Close
              </Button>
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-hidden">
            {learningProject && <ProjectLearningPanel project={learningProject} />}
          </div>
        </DialogContent>
      </Dialog>

      {/* PFMEA — full-viewport surface (not a centered popout) */}
      <Dialog
        open={pfmeaOpen}
        onOpenChange={(open) => {
          if (!open) {
            closePfmeaProcessMap();
          }
          setPfmeaOpen(open);
        }}
      >
        <DialogContent
          className={cn(
            'relative fixed inset-0 z-50 flex h-[100dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-background p-0 shadow-none overflow-hidden md:top-16 md:h-[calc(100dvh-4rem)] md:max-h-[calc(100dvh-4rem)]',
            'md:max-w-none md:max-h-none md:rounded-none',
            '[&>button]:hidden',
          )}
        >
          <DialogHeader className="px-2 md:px-4 py-1.5 md:py-2 border-b flex-shrink-0 bg-background">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="text-lg md:text-xl font-bold">Process FMEA</DialogTitle>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  disabled={!selectedProject?.id}
                  onClick={openPfmeaProcessMap}
                >
                  <Network className="w-4 h-4 mr-1.5" />
                  Process Map
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPfmeaOpen(false)}
                  className="h-7 px-2 text-[9px] md:text-xs"
                >
                  Close
                </Button>
              </div>
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 md:px-4 py-3 md:py-4">
            <PFMEAManagement projectId={selectedProject?.id} refreshTrigger={pfmeaDataRefreshNonce} />
          </div>
        </DialogContent>
      </Dialog>

      {/* Process Map — full-viewport surface */}
      <Dialog
        open={pfmeaProcessMapOpen}
        onOpenChange={(open) => {
          if (!open) closePfmeaProcessMap();
        }}
      >
        <DialogContent
          className={cn(
            'relative fixed inset-0 z-50 flex h-[100dvh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-background p-0 shadow-none overflow-hidden md:top-16 md:h-[calc(100dvh-4rem)] md:max-h-[calc(100dvh-4rem)]',
            'md:max-w-none md:max-h-none md:rounded-none',
            '[&>button]:hidden',
          )}
        >
          <DialogHeader className="px-2 md:px-4 py-1.5 md:py-2 border-b flex-shrink-0 bg-background">
            <div className="flex items-center justify-between gap-2">
              <DialogTitle className="text-lg md:text-xl font-bold">Process Map</DialogTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={closePfmeaProcessMap}
                className="h-7 px-2 text-[9px] md:text-xs"
              >
                Close
              </Button>
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 md:px-4 py-3 md:py-4">
            <StructureManager onBack={closePfmeaProcessMap} />
          </div>
        </DialogContent>
      </Dialog>

      {removalTarget && (
        <RequestRemovalDialog
          open
          onOpenChange={(open) => {
            if (!open) setRemovalTarget(null);
          }}
          entity="project"
          publicKey={removalTarget.publicKey}
          name={removalTarget.name}
        />
      )}
    </>;
}