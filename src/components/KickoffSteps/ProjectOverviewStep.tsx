import React, { useState, useEffect, useMemo } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  AlertCircle,
  CheckCircle,
  BadgeCheck,
  Edit3,
  Save,
  X,
  Target,
  XCircle,
  AlertTriangle,
  Eye,
  ArrowUp,
  ArrowDown,
  HelpCircle,
  Ban,
  Hammer,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { useProject } from '@/contexts/ProjectContext';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useGlobalPublicSettings } from '@/hooks/useGlobalPublicSettings';
import { RiskManagementWindow } from '@/components/RiskManagementWindow';
import { ProjectVisualizerDialog } from '@/components/ProjectVisualizerDialog';
import { reportUserFacingError } from '@/utils/errorReporting';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  computeProjectMatchExplanation,
  physicalCapabilityToEffortSegment,
  projectSkillLevelToIndex,
  userSkillLevelToIndex,
  type MatchAxisSentiment,
  type ProjectMatchExplanation,
  type ProjectMatchRecommendationTier,
} from '@/utils/projectMatchRecommendation';
import {
  parseProjectChallengeItems,
  type ProjectChallengeItem,
} from '@/utils/projectChallengeItems';
import { resolveCatalogCoverUrl } from '@/utils/catalogCoverImage';
import { cn } from '@/lib/utils';

function MatchReasonRow({ axis, text }: { axis: MatchAxisSentiment | null; text: string }) {
  const icon =
    axis === 'positive' ? (
      <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />
    ) : axis === 'negative' ? (
      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive-soft" aria-hidden />
    ) : (
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning-soft" aria-hidden />
    );
  const label =
    axis === 'positive'
      ? 'Positive signal'
      : axis === 'negative'
        ? 'Needs attention'
        : axis === 'neutral'
          ? 'Mixed or matched signal'
          : 'Incomplete comparison';
  return (
    <li className="flex gap-2">
      <span className="inline-flex shrink-0" title={label}>
        {icon}
      </span>
      <span className="min-w-0 leading-snug">{text}</span>
    </li>
  );
}

export type { ProjectMatchRecommendationTier } from '@/utils/projectMatchRecommendation';

const MATCH_TIER_COPY: Record<
  ProjectMatchRecommendationTier,
  {
    title: string;
    subtitle: string;
    Icon: LucideIcon;
    cardClass: string;
    iconWrapClass: string;
    titleClass: string;
    subtitleClass: string;
  }
> = {
  not_yet: {
    title: 'Not recommended',
    subtitle: 'Skill or physical effort signals suggest waiting or more preparation.',
    Icon: Ban,
    cardClass: 'border-destructive-soft/40 bg-destructive-soft/10',
    iconWrapClass: 'bg-destructive-soft/15 text-destructive-soft',
    titleClass: 'text-destructive-soft',
    subtitleClass: 'text-muted-foreground',
  },
  proceed_mindfully: {
    title: 'Stretch',
    subtitle: 'Mixed signals: move forward with clear eyes on risk and scope.',
    Icon: AlertTriangle,
    cardClass: 'border-warning-soft/40 bg-warning-soft/10',
    iconWrapClass: 'bg-warning-soft/15 text-warning-soft',
    titleClass: 'text-warning-soft-foreground',
    subtitleClass: 'text-muted-foreground',
  },
  ready_to_start: {
    title: 'This project is a great fit',
    subtitle: 'Skill and physical effort alignment supports starting this project.',
    Icon: BadgeCheck,
    cardClass: 'border-success/40 bg-success/10',
    iconWrapClass: 'bg-success text-success-foreground shadow-sm shadow-success/25',
    titleClass: 'text-success',
    subtitleClass: 'text-muted-foreground',
  },
};

function collectMatchProjectPhotos(project: {
  cover_image?: string | null;
  image?: string | null;
  images?: string[] | null;
} | null): string[] {
  if (!project) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (value: string | null | undefined) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (trimmed.length === 0 || seen.has(trimmed)) return;
    seen.add(trimmed);
    out.push(trimmed);
  };
  push(project.cover_image);
  push(project.image);
  if (Array.isArray(project.images)) {
    for (const url of project.images) push(url);
  }
  return out;
}

function MatchProjectPhotoGallery({
  photos,
  projectName,
  className,
}: {
  photos: string[];
  projectName: string | null | undefined;
  className?: string;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const canScroll = photos.length > 1;
  const activeUrl = photos[selectedIndex];

  if (photos.length === 0 || activeUrl == null) return null;

  const goPrev = () => {
    setSelectedIndex((current) => (current - 1 + photos.length) % photos.length);
  };
  const goNext = () => {
    setSelectedIndex((current) => (current + 1) % photos.length);
  };

  return (
    <div
      className={cn(
        'relative min-h-[14rem] overflow-hidden rounded-lg border border-border/60 bg-muted sm:min-h-[16rem] md:min-h-[20rem]',
        className
      )}
      aria-label="Project photos"
      role="region"
    >
      <img
        src={resolveCatalogCoverUrl(activeUrl, 'grid')}
        alt={
          projectName
            ? `${projectName} photo${canScroll ? ` ${selectedIndex + 1} of ${photos.length}` : ''}`
            : 'Project photo'
        }
        className="absolute inset-0 h-full w-full object-cover"
        loading={selectedIndex === 0 ? 'eager' : 'lazy'}
        decoding="async"
      />
      {canScroll ? (
        <>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="absolute left-2 top-1/2 z-10 h-8 w-8 -translate-y-1/2 border-0 bg-background/90 shadow-md"
            onClick={goPrev}
            aria-label="Previous project photo"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="absolute right-2 top-1/2 z-10 h-8 w-8 -translate-y-1/2 border-0 bg-background/90 shadow-md"
            onClick={goNext}
            aria-label="Next project photo"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <div className="absolute inset-x-0 bottom-2 z-10 flex justify-center gap-1.5">
            {photos.map((url, index) => (
              <button
                key={url}
                type="button"
                className={cn(
                  'h-1.5 w-1.5 rounded-full bg-background/70 shadow-sm transition-opacity',
                  index === selectedIndex ? 'bg-background ring-1 ring-foreground/30' : 'opacity-70'
                )}
                aria-label={`Show photo ${index + 1}`}
                onClick={() => setSelectedIndex(index)}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

interface ProjectOverviewStepProps {
  onComplete: () => void;
  isCompleted: boolean;
  checkedOutputs?: Set<string>;
  onOutputToggle?: (outputId: string) => void;
  /** `kickoff`: recommendation block + nested "Project details" accordion. `workflow`: details fields only (single accordion lives on the workflow overview page). */
  mode?: 'kickoff' | 'workflow';
  /**
   * From `user_profiles.skill_level` only (via KickoffWorkflow). Required for Match "Your level"
   * on skill - never derived from the project run or template.
   */
  profileSkillLevel?: string | null;
  /**
   * From `user_profiles.physical_capability` only (via KickoffWorkflow). Required for Match
   * "Your level" on effort - never derived from the project run or template.
   */
  profilePhysicalCapability?: string | null;
  /**
   * When provided by KickoffWorkflow, use this instead of recomputing match locally.
   */
  matchExplanationOverride?: ProjectMatchExplanation | null;
}
export const ProjectOverviewStep: React.FC<ProjectOverviewStepProps> = ({
  onComplete,
  isCompleted: _isCompleted,
  checkedOutputs = new Set(),
  onOutputToggle,
  mode = 'kickoff',
  profileSkillLevel,
  profilePhysicalCapability,
  matchExplanationOverride,
}) => {
  const {
    currentProjectRun,
    updateProjectRun,
    currentProject,
    deleteProjectRun,
    projects
  } = useProject();
  const {
    user,
    loading: authLoading,
  } = useAuth();
  const navigate = useNavigate();
  const { projectCatalogEnabled } = useGlobalPublicSettings();
  const templateProject = currentProject || projects.find(project => project.id === currentProjectRun?.projectId) || null;
  const runDescription = currentProjectRun?.description?.trim();
  const templateDescription = templateProject?.description?.trim();
  const resolvedProjectDescription = runDescription && runDescription.length > 0
    ? runDescription
    : (templateDescription || '');
  const matchProjectName =
    (typeof currentProjectRun?.customProjectName === 'string' &&
    currentProjectRun.customProjectName.trim() !== ''
      ? currentProjectRun.customProjectName.trim()
      : null) ??
    (typeof currentProjectRun?.name === 'string' && currentProjectRun.name.trim() !== ''
      ? currentProjectRun.name.trim()
      : null) ??
    (typeof templateProject?.name === 'string' && templateProject.name.trim() !== ''
      ? templateProject.name.trim()
      : null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    name: currentProjectRun?.name || '',
    description: resolvedProjectDescription
  });
  const [riskManagementOpen, setRiskManagementOpen] = useState(false);
  const [projectVisualizerOpen, setProjectVisualizerOpen] = useState(false);
  /** Only used when parent did not pass profile levels (e.g. workflow overview). */
  const [fetchedProfileSkillLevel, setFetchedProfileSkillLevel] = useState<string | null>(null);
  const [fetchedProfilePhysicalCapability, setFetchedProfilePhysicalCapability] = useState<string | null>(null);

  const parentProvidesProfileLevels =
    profileSkillLevel !== undefined || profilePhysicalCapability !== undefined;

  // Your level: user_profiles only - never project run / template skill or effort.
  useEffect(() => {
    if (parentProvidesProfileLevels) return;
    if (authLoading) return;
    if (!user?.id) {
      setFetchedProfileSkillLevel(null);
      setFetchedProfilePhysicalCapability(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('skill_level, physical_capability')
        .eq('user_id', user.id)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        await reportUserFacingError({
          source: 'kickoff',
          operation: 'load_match_profile',
          userId: user.id,
          projectRunId: currentProjectRun?.id,
          stepId: 'kickoff-step-1',
          error,
          userMessage: 'Failed to load your profile skill and effort levels.',
          notificationTitle: 'Profile load failed',
        });
        setFetchedProfileSkillLevel(null);
        setFetchedProfilePhysicalCapability(null);
        return;
      }
      setFetchedProfileSkillLevel(
        typeof data?.skill_level === 'string' && data.skill_level.trim() !== ''
          ? data.skill_level.trim()
          : null
      );
      setFetchedProfilePhysicalCapability(
        typeof data?.physical_capability === 'string' && data.physical_capability.trim() !== ''
          ? data.physical_capability.trim()
          : null
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [parentProvidesProfileLevels, authLoading, user?.id, currentProjectRun?.id]);

  const userSkillLevel = parentProvidesProfileLevels
    ? (profileSkillLevel ?? null)
    : fetchedProfileSkillLevel;
  const userPhysicalCapability = parentProvidesProfileLevels
    ? (profilePhysicalCapability ?? null)
    : fetchedProfilePhysicalCapability;
  // Fetch from database as backup if templateProject doesn't have the fields
  const [fetchedProjectInfo, setFetchedProjectInfo] = useState<{
    skillLevel?: string | null;
    effortLevel?: string | null;
    projectChallenges?: string | null;
    projectChallengeItems?: ProjectChallengeItem[];
    estimatedTime?: string | null;
    estimatedTotalTime?: string | null;
    typicalProjectSize?: number | null;
    scalingUnit?: string | null;
    itemType?: string | null;
    budgetPerUnit?: string | null;
    budgetPerTypicalSize?: string | null;
  } | null>(null);
  const [learnMoreChallenge, setLearnMoreChallenge] = useState<ProjectChallengeItem | null>(null);
  
  // Handle both camelCase (from transformed Project interface) and snake_case (from raw database)
  // estimated_total_time is the "Total time for typical project size" field from project info editor
  // Check for both null/undefined and empty string, and handle string trimming
  // Priority: templateProject (transformed) > fetchedProjectInfo (from DB) > currentProjectRun
  const rawEstimatedTotalTime = templateProject?.estimatedTotalTime ?? fetchedProjectInfo?.estimatedTotalTime ?? (templateProject as any)?.estimated_total_time ?? (currentProjectRun as any)?.estimatedTotalTime;
  const displayEstimatedTotalTime = rawEstimatedTotalTime && typeof rawEstimatedTotalTime === 'string' 
    ? (rawEstimatedTotalTime.trim() || null)
    : (rawEstimatedTotalTime || null);
  const rawTypicalProjectSize = templateProject?.typicalProjectSize ?? fetchedProjectInfo?.typicalProjectSize ?? (templateProject as any)?.typical_project_size ?? (currentProjectRun as any)?.typicalProjectSize;
  const displayTypicalProjectSize = rawTypicalProjectSize != null ? rawTypicalProjectSize : null;

  useEffect(() => {
    const fetchProjectInfo = async () => {
      if (templateProject && templateProject.id) {
        try {
          const { data, error } = await supabase
            .from('projects')
            .select('skill_level, effort_level, project_challenges, project_challenge_items, estimated_time, estimated_total_time, typical_project_size, scaling_unit, item_type, budget_per_unit, budget_per_typical_size')
            .eq('id', templateProject.id)
            .maybeSingle();
          
          if (error) {
            await reportUserFacingError({
              source: 'kickoff',
              operation: 'load_project_overview_details',
              userId: user?.id,
              projectId: templateProject.id,
              projectRunId: currentProjectRun?.id,
              stepId: 'kickoff-step-1',
              error,
              userMessage: 'Failed to load project details.',
              notificationTitle: 'Kickoff project details load failed',
            });
            return;
          }
          
          if (data) {
            setFetchedProjectInfo({
              skillLevel: data.skill_level,
              effortLevel: data.effort_level,
              projectChallenges: data.project_challenges,
              projectChallengeItems: parseProjectChallengeItems(data.project_challenge_items),
              estimatedTime: data.estimated_time,
              estimatedTotalTime: data.estimated_total_time,
              typicalProjectSize: data.typical_project_size,
              scalingUnit: data.scaling_unit,
              itemType: data.item_type,
              budgetPerUnit: data.budget_per_unit,
              budgetPerTypicalSize: data.budget_per_typical_size
            });
          }
        } catch (error) {
          await reportUserFacingError({
            source: 'kickoff',
            operation: 'load_project_overview_details',
            userId: user?.id,
            projectId: templateProject.id,
            projectRunId: currentProjectRun?.id,
            stepId: 'kickoff-step-1',
            error,
            userMessage: 'Failed to load project details.',
            notificationTitle: 'Kickoff project details load failed',
          });
        }
      }
    };
    
    fetchProjectInfo();
  }, [templateProject?.id]);

  // Use templateProject fields first (already transformed), then fetched info, then currentProjectRun
  const displayScalingUnit = templateProject?.scalingUnit ?? fetchedProjectInfo?.scalingUnit ?? (currentProjectRun as any)?.scalingUnit;
  const displayProjectChallenges = templateProject?.projectChallenges ?? fetchedProjectInfo?.projectChallenges ?? (currentProjectRun as any)?.projectChallenges;
  const displayChallengeItems = (() => {
    const fromTemplate = templateProject?.projectChallengeItems;
    if (Array.isArray(fromTemplate) && fromTemplate.length > 0) return fromTemplate;
    const fromFetch = fetchedProjectInfo?.projectChallengeItems;
    if (Array.isArray(fromFetch) && fromFetch.length > 0) return fromFetch;
    const fromRun = (currentProjectRun as { projectChallengeItems?: ProjectChallengeItem[] } | null)?.projectChallengeItems;
    return parseProjectChallengeItems(fromRun);
  })();
  const displaySkillLevel = templateProject?.skillLevel ?? fetchedProjectInfo?.skillLevel ?? (currentProjectRun as any)?.skillLevel;
  const displayEstimatedTime = templateProject?.estimatedTime ?? fetchedProjectInfo?.estimatedTime ?? (currentProjectRun as any)?.estimatedTime;
  const displayEffortLevel = templateProject?.effortLevel ?? fetchedProjectInfo?.effortLevel ?? (currentProjectRun as any)?.effortLevel;

  const matchExplanation = useMemo(() => {
    if (mode !== 'kickoff' || !currentProjectRun) return null;
    if (matchExplanationOverride != null) return matchExplanationOverride;
    return computeProjectMatchExplanation({
      projectSkillLevel: displaySkillLevel,
      userSkillLevel: userSkillLevel,
      projectEffortLevel: displayEffortLevel,
      userPhysicalCapability: userPhysicalCapability,
      projectChallengesText: displayProjectChallenges,
    });
  }, [
    mode,
    currentProjectRun?.id,
    matchExplanationOverride,
    displaySkillLevel,
    userSkillLevel,
    displayEffortLevel,
    userPhysicalCapability,
    displayProjectChallenges,
  ]);

  // Budget fields - handle both camelCase and snake_case
  const rawBudgetPerUnit = (templateProject as any)?.budgetPerUnit ?? (templateProject as any)?.budget_perUnit ?? fetchedProjectInfo?.budgetPerUnit ?? (currentProjectRun as any)?.budgetPerUnit ?? (currentProjectRun as any)?.budget_perUnit;
  const displayBudgetPerUnit = rawBudgetPerUnit && typeof rawBudgetPerUnit === 'string' 
    ? (rawBudgetPerUnit.trim() || null)
    : (rawBudgetPerUnit || null);
  
  const rawBudgetPerTypicalSize = (templateProject as any)?.budgetPerTypicalSize ?? (templateProject as any)?.budget_perTypicalsize ?? fetchedProjectInfo?.budgetPerTypicalSize ?? (currentProjectRun as any)?.budgetPerTypicalSize ?? (currentProjectRun as any)?.budget_perTypicalsize;
  const displayBudgetPerTypicalSize = rawBudgetPerTypicalSize && typeof rawBudgetPerTypicalSize === 'string' 
    ? (rawBudgetPerTypicalSize.trim() || null)
    : (rawBudgetPerTypicalSize || null);

  // Helper function to get position index for slider (0, 1, or 2)
  const getLevelPosition = (level: string | null | undefined, levels: string[]): number => {
    if (!level) return -1;
    const normalized = level.toLowerCase();
    const index = levels.findIndex(l => l.toLowerCase() === normalized);
    return index >= 0 ? index : -1;
  };

  // Helper function to render 3-step slider
  /** Map profile physical_capability to 0-2 for the Low/Medium/High track (same scale as recommendation logic). */
  const getPhysicalCapabilitySegmentIndex = (cap: string | null | undefined): number =>
    physicalCapabilityToEffortSegment(cap) ?? -1;

  const renderLevelSlider = (
    currentLevel: string | null | undefined,
    levels: string[],
    labels: string[],
    userLevel?: string | null,
    comparison?: { type: string; message: string } | null,
    /** When set (0-2), positions the “Your level” arrow on that segment (e.g. physical_capability vs Low/Medium/High). */
    userLevelSegmentOverride?: number | null
  ) => {
    const rawProjectPos = getLevelPosition(currentLevel, levels);
    const position =
      rawProjectPos >= 0
        ? rawProjectPos
        : (() => {
            const pi = projectSkillLevelToIndex(currentLevel);
            if (pi === null) return -1;
            const maxSeg = Math.max(0, levels.length - 1);
            return Math.min(pi, maxSeg);
          })();
    const hasValue = position >= 0;

    // Map position to center of section: 0 -> 16.66%, 1 -> 50%, 2 -> 83.33%
    const getArrowPosition = (pos: number): number => {
      if (pos === 0) return 16.66; // Center of first section (0-33.33%)
      if (pos === 1) return 50;    // Center of middle section (33.33-66.66%)
      if (pos === 2) return 83.33; // Center of third section (66.66-100%)
      return 50; // Default to middle
    };

    // Use the same canonical scale as computeProjectMatchExplanation / userSkillLevelToIndex so
    // profile values (newbie | confident | hero from survey, Beginner | … from onboarding) align
    // with the three-track UI (clamp professional → advanced segment).
    const userLevelIndex =
      userLevelSegmentOverride !== undefined && userLevelSegmentOverride !== null && userLevelSegmentOverride >= 0
        ? userLevelSegmentOverride
        : userLevel
          ? (() => {
              const idx = userSkillLevelToIndex(userLevel);
              if (idx === null) return -1;
              const maxSeg = Math.max(0, levels.length - 1);
              return Math.min(idx, maxSeg);
            })()
          : -1;

    return (
      <div className="mt-2 relative pt-1 pb-1 min-h-[52px]">
        {/* Slider track with colored sections */}
        <div className="relative h-6 rounded-full flex items-center overflow-hidden">
          {/* Color blocks - token ramp (success → warning-soft → muted-foreground) */}
          <div className="absolute inset-0 flex">
            <div className="w-1/3 bg-success"></div>
            <div className="w-1/3 bg-warning-soft"></div>
            <div className="w-1/3 bg-muted-foreground"></div>
          </div>
          {/* Three segments with labels */}
          {levels.map((_, index) => (
            <div
              key={index}
              className="flex-1 h-full flex items-center justify-center border-r last:border-r-0 border-border/50 relative z-10"
            >
              <span
                className={`text-[9px] font-medium px-0.5 text-center leading-tight ${
                  index === 0
                    ? 'text-success-foreground'
                    : index === 1
                      ? 'text-warning-soft-foreground'
                      : 'text-background'
                }`}
              >
                {labels[index]}
              </span>
            </div>
          ))}
        </div>
        
        {/* Arrow indicators for project and user levels (independent - show profile even if project level missing) */}
        {(hasValue || userLevelIndex >= 0) && (
          <div>
            {/* This project: arrow above label, arrow nearly touching the bar */}
            {hasValue ? (
              <div
                className="absolute top-7 left-0 flex flex-col items-center justify-center gap-0 transition-all duration-200 z-10 -mt-px pointer-events-none"
                style={{
                  left: `${getArrowPosition(position)}%`,
                  transform: 'translateX(-50%)'
                }}
              >
                <ArrowUp className="w-3.5 h-3.5 text-foreground drop-shadow-sm shrink-0" />
                <span className="text-[9px] text-muted-foreground whitespace-nowrap leading-tight">
                  This project
                </span>
              </div>
            ) : null}

            {/* Your level: label above arrow, arrow tight to bar */}
            {userLevelIndex >= 0 && (
              <div
                className="absolute bottom-full left-0 flex flex-col items-center justify-center gap-0 transition-all duration-200 z-10 mb-px pointer-events-none"
                style={{
                  left: `${getArrowPosition(userLevelIndex)}%`,
                  transform: 'translateX(-50%)'
                }}
              >
                <span className="text-[9px] text-muted-foreground whitespace-nowrap leading-tight">
                  Your level
                </span>
                <ArrowDown className="w-3.5 h-3.5 text-foreground drop-shadow-sm shrink-0" />
              </div>
            )}
          </div>
        )}
        
        {!hasValue && userLevelIndex < 0 && (
          <p className="text-xs text-muted-foreground mt-1 text-center">Not specified</p>
        )}
        {!hasValue && userLevelIndex >= 0 && (
          <p className="text-xs text-muted-foreground mt-1 text-center">Project level not specified</p>
        )}
        {/* Mismatch / caution only (no green "your level matches" row) */}
        {userLevel && comparison && comparison.type !== 'success' && (
          <div className="mt-2 flex items-center gap-1.5">
            {comparison.type === 'error' && (
              <AlertTriangle className="w-3 h-3 shrink-0 text-destructive-soft" />
            )}
            {comparison.type === 'warning' && (
              <AlertTriangle className="w-3 h-3 shrink-0 text-warning-soft" />
            )}
            <span
              className={`text-xs ${
                comparison.type === 'error' ? 'text-destructive-soft' : 'text-warning-soft-foreground'
              }`}
            >
              {comparison.message}
            </span>
          </div>
        )}
      </div>
    );
  };

  // Helper function to get skill level comparison
  const getSkillLevelComparison = () => {
    const projectIndex = projectSkillLevelToIndex(displaySkillLevel);
    const userIndex = userSkillLevelToIndex(userSkillLevel);
    if (projectIndex === null || userIndex === null) return null;
    if (userIndex >= projectIndex) {
      return {
        type: 'success',
        message: 'Your skill level matches or exceeds the project requirements.'
      };
    }
    if (projectIndex === 1 && userIndex === 0) {
      return {
        type: 'warning',
        message:
          'This project requires intermediate skills, but your skill level is beginner. Consider getting help or additional guidance.'
      };
    }
    if (projectIndex >= 2 && userIndex < projectIndex) {
      return {
        type: 'error',
        message:
          'This project requires advanced skills, but your skill level is below this. This project may be too challenging without significant experience or professional help.'
      };
    }
    return null;
  };

  // Helper function to get effort level comparison
  // Note: Using physical_capability as a proxy for effort level since user profile doesn't have effort_level
  const getEffortLevelComparison = () => {
    const projectEffort = (displayEffortLevel || '').toLowerCase();
    if (!projectEffort) return null;

    const effortLevels = ['low', 'medium', 'high'];
    const projectIndex = effortLevels.indexOf(projectEffort);
    const userSeg = physicalCapabilityToEffortSegment(userPhysicalCapability);
    if (projectIndex === -1 || userSeg === null) return null;
    const userIndex = userSeg;

    // Adjust comparison logic based on effort vs capability mapping
    if (userIndex >= projectIndex) {
      return {
        type: 'success',
        message: 'Your physical capability matches or exceeds the project physical effort requirements.'
      };
    } else if (projectEffort === 'medium' && userIndex < 1) {
      return {
        type: 'warning',
        message: 'This project requires medium physical effort, but your physical capability may be limited. Consider the physical demands before proceeding.'
      };
    } else if (projectEffort === 'high' && userIndex < 2) {
      return {
        type: 'error',
        message: 'This project requires high physical effort, but your physical capability may not be sufficient. This project may be too physically demanding.'
      };
    }
    return null;
  };

  // Helper function to parse categories (handles JSON strings and removes {} and "")
  const parseCategories = (categories: any): string[] => {
    if (!categories) return [];

    // If it's already an array, return unique values
    if (Array.isArray(categories)) {
      return Array.from(new Set(categories.filter(Boolean)));
    }

    // If it's a string, try to parse as JSON first
    if (typeof categories === 'string') {
      // Try to parse as JSON
      try {
        const parsed = JSON.parse(categories);
        if (Array.isArray(parsed)) {
          return Array.from(new Set(parsed.filter(Boolean)));
        }
        // If parsed but not array, return as single item
        return [String(parsed)].filter(Boolean);
      } catch {
        // Not JSON, treat as comma-separated string
        const split = categories.split(',').map((c: string) => c.trim()).filter(Boolean);
        // Remove any JSON-like artifacts (quotes, braces)
        const cleaned = split.map(cat => cat.replace(/["']/g, '').replace(/^\{|\}$/g, '').trim()).filter(Boolean);
        return Array.from(new Set(cleaned));
      }
    }

    // For any other type, convert to string and clean
    const str = String(categories);
    const cleaned = str.replace(/["']/g, '').replace(/^\{|\}$/g, '').trim();
    return cleaned ? [cleaned] : [];
  };

  // CRITICAL FIX: Delete project instead of just marking cancelled
  // This ensures cancelled projects don't appear in stats or get reopened
  const handleCancelProject = async () => {
    if (!currentProjectRun) return;
    try {
      // Delete the project run entirely from database
      deleteProjectRun(currentProjectRun.id);
            if (projectCatalogEnabled) {
        navigate('/projects');
      } else {
        navigate('/', { state: { view: 'user' } });
      }
    } catch (error) {
      await reportUserFacingError({
        source: 'kickoff',
        operation: 'remove_project_from_match_step',
        userId: user?.id,
        projectRunId: currentProjectRun.id,
        stepId: 'kickoff-step-1',
        error,
        userMessage: 'Failed to remove project.',
        notificationTitle: 'Kickoff project removal failed',
      });
    }
  };
  const handleSave = async () => {
    if (!currentProjectRun) return;
    await updateProjectRun({
      ...currentProjectRun,
      name: editForm.name,
      description: editForm.description,
      updatedAt: new Date()
    });
    setIsEditing(false);
  };
  const handleCancel = () => {
    setEditForm({
      name: currentProjectRun?.name || '',
      description: resolvedProjectDescription
    });
    setIsEditing(false);
  };
  if (!currentProjectRun) {
    return <div>No project selected</div>;
  }
  const skillComparison = getSkillLevelComparison();
  const effortComparison = getEffortLevelComparison();
  const categories = parseCategories(currentProjectRun?.category || templateProject?.category);
  
  // Format scaling unit, using item_type if scaling unit is "per item"
  // Priority: templateProject > fetchedProjectInfo > currentProjectRun
  const itemType = (templateProject as any)?.item_type ?? (templateProject as any)?.itemType ?? fetchedProjectInfo?.itemType ?? (currentProjectRun as any)?.itemType;

  const formattedScalingUnit = displayScalingUnit ? (() => {
    const scalingUnitToUse = displayScalingUnit;
    const normalizedScalingUnit = scalingUnitToUse.toLowerCase().trim();
    
    // If scaling unit is "per item" and we have an item_type, use the item_type
    if (normalizedScalingUnit === 'per item') {
      if (itemType && typeof itemType === 'string' && itemType.trim().length > 0) {
        const displayValue = itemType.trim().toLowerCase();
        return displayValue;
      }
      return 'item';
    }
    
    // Remove "per " prefix if present, return lowercase unit
    return normalizedScalingUnit.startsWith('per ') ? normalizedScalingUnit.replace('per ', '') : normalizedScalingUnit;
  })() : null;

  /** Sits directly under the “More project details” accordion header, above the Description row. */
  const projectVisualizerUnderAccordionHeader = (
    <div className="mb-2 w-full border-b border-border/50 pb-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!templateProject?.id}
        onClick={() => setProjectVisualizerOpen(true)}
        className="h-7 gap-2 text-[11px]"
      >
        <Eye className="h-3.5 w-3.5" />
        Project Visualizer
      </Button>
    </div>
  );

  const projectDetailsFields = (
    <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
            <div className="flex-1 min-w-0 sm:col-span-2">
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <div className="flex items-center gap-1">
                  <Label className="text-xs">Project Challenges</Label>
                  <TooltipProvider delayDuration={0}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" className="p-0 border-0 bg-transparent cursor-help hover:opacity-70 transition-opacity focus:outline-none" aria-label="What are project challenges?">
                          <HelpCircle className="w-4 h-4 text-muted-foreground" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-xs z-50" side="top">
                        <p className="text-sm">Known difficulties or risks for this project, for example, access, materials, or skill demands. Use these to plan ahead.</p>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setRiskManagementOpen(true)}
                  className="h-6 px-2 text-[10px] bg-muted/50 hover:bg-muted border-muted"
                >
                  <Eye className="w-3 h-3 mr-1" />
                  See All Potential Challenges
                </Button>
              </div>
              <p className="text-xs text-muted-foreground whitespace-pre-line mt-0.5">
                {displayProjectChallenges || 'None specified'}
              </p>
            </div>
          </div>

          <div className="mt-2 pt-2 border-t">
            <div className="mb-2">
              <Label className="text-xs">Category</Label>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {categories.length > 0 ? categories.map((cat, idx) => <Badge key={idx} variant="outline" className="text-xs">
                      {cat}
                    </Badge>) : <Badge variant="outline" className="text-xs">Not specified</Badge>}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* Left Column */}
              <div>
                <div className="flex items-center gap-1 mb-0">
                  <Label className="text-xs">Project Skill Level</Label>
                  <TooltipProvider delayDuration={0}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" className="p-0 border-0 bg-transparent cursor-help hover:opacity-70 transition-opacity focus:outline-none">
                          <HelpCircle className="w-4 h-4 text-muted-foreground" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-sm z-50" side="top">
                        <p className="text-sm">
                          <strong>Skill level</strong> (technical expertise required):
                        </p>
                        <ul className="text-xs mt-1 space-y-0.5 list-disc pl-4">
                          <li><strong>Beginner:</strong> Basic tools, follow-along (e.g. assemble furniture, paint a wall)</li>
                          <li><strong>Intermediate:</strong> Some experience (e.g. install trim, replace a fixture)</li>
                          <li><strong>Advanced:</strong> Trade-level (e.g. electrical, plumbing, complex layout)</li>
                        </ul>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                {renderLevelSlider(displaySkillLevel, ['Beginner', 'Intermediate', 'Advanced'], ['Beginner', 'Intermediate', 'Advanced'], userSkillLevel, skillComparison)}
              </div>

              {/* Right Column */}
              <div>
                <Label className="text-xs">Estimated Budget</Label>
                <div className="mt-1 space-y-1">
                  {/* Line 1: Budget per unit + unit */}
                  {displayBudgetPerUnit && formattedScalingUnit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {displayBudgetPerUnit.startsWith('$') ? displayBudgetPerUnit : `$${displayBudgetPerUnit}`}
                      </Badge>
                      <span className="text-xs sm:text-sm text-muted-foreground">per</span>
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {formattedScalingUnit}
                      </Badge>
                    </div>
                  ) : null}
                  
                  {/* Line 2: Budget per typical project size */}
                  {displayBudgetPerTypicalSize && displayTypicalProjectSize && formattedScalingUnit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {displayBudgetPerTypicalSize.startsWith('$') ? displayBudgetPerTypicalSize : `$${displayBudgetPerTypicalSize}`}
                      </Badge>
                      <span className="text-xs sm:text-sm text-muted-foreground">per</span>
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {displayTypicalProjectSize} {formattedScalingUnit}
                      </Badge>
                      <span className="text-xs sm:text-sm text-muted-foreground">typical project size</span>
                    </div>
                  ) : null}
                  
                  {!displayBudgetPerUnit && !displayBudgetPerTypicalSize && (
                    <span className="text-xs sm:text-sm text-muted-foreground">Not specified</span>
                  )}
                </div>
              </div>

              {/* Left Column - Second Row */}
              <div>
                <div className="flex items-center gap-1 mb-0">
                  <Label className="text-xs">Project Physical Effort Level</Label>
                  <TooltipProvider delayDuration={0}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" className="p-0 border-0 bg-transparent cursor-help hover:opacity-70 transition-opacity focus:outline-none">
                          <HelpCircle className="w-4 h-4 text-muted-foreground" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-sm z-50" side="top">
                        <p className="text-sm">
                          <strong>Physical effort level</strong> (intensity and duration):
                        </p>
                        <ul className="text-xs mt-1 space-y-0.5 list-disc pl-4">
                          <li><strong>Low:</strong> Light physical effort (e.g. painting a room for a few hours)</li>
                          <li><strong>Medium:</strong> Moderate lifting and duration (e.g. carrying loads, demo for several hours)</li>
                          <li><strong>High:</strong> Heavy or sustained physical effort (e.g. heavy materials, mixing and moving loads for extended periods)</li>
                        </ul>
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                {renderLevelSlider(
                  displayEffortLevel,
                  ['Low', 'Medium', 'High'],
                  ['Low', 'Medium', 'High'],
                  userPhysicalCapability,
                  effortComparison,
                  getPhysicalCapabilitySegmentIndex(userPhysicalCapability)
                )}
              </div>

              {/* Right Column - Second Row */}
              <div>
                <Label className="text-xs">Estimated Time</Label>
                <div className="mt-1 space-y-1">
                  {/* Line 1: Estimated time per unit + unit */}
                  {displayEstimatedTime && formattedScalingUnit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {displayEstimatedTime}
                      </Badge>
                      <span className="text-xs sm:text-sm text-muted-foreground">per</span>
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {formattedScalingUnit}
                      </Badge>
                    </div>
                  ) : null}
                  
                  {/* Line 2: Total time + typical project size */}
                  {displayEstimatedTotalTime && displayTypicalProjectSize && formattedScalingUnit ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {displayEstimatedTotalTime}
                      </Badge>
                      <span className="text-xs sm:text-sm text-muted-foreground">per</span>
                      <Badge variant="outline" className="text-xs sm:text-sm">
                        {displayTypicalProjectSize} {formattedScalingUnit}
                      </Badge>
                      <span className="text-xs sm:text-sm text-muted-foreground">typical project size</span>
                    </div>
                  ) : null}
                  
                  {!displayEstimatedTime && !displayEstimatedTotalTime && (
                    <span className="text-xs sm:text-sm text-muted-foreground">Not specified</span>
                  )}
                </div>
              </div>
            </div>
          </div>
    </>
  );

  if (mode === 'workflow') {
    return (
      <div className="space-y-3">
        {projectVisualizerUnderAccordionHeader}
        {projectDetailsFields}
        {templateProject && (
          <RiskManagementWindow
            open={riskManagementOpen}
            onOpenChange={setRiskManagementOpen}
            projectId={templateProject.id}
            mode="template"
            readOnly={true}
          />
        )}
        <ProjectVisualizerDialog
          open={projectVisualizerOpen}
          onOpenChange={setProjectVisualizerOpen}
          projectId={templateProject?.id ?? null}
          projectName={currentProjectRun?.customProjectName ?? currentProjectRun?.name ?? templateProject?.name ?? ''}
          phases={templateProject?.phases ?? null}
          typicalProjectSize={typeof rawTypicalProjectSize === 'number' ? rawTypicalProjectSize : null}
          scalingUnit={formattedScalingUnit}
        />
      </div>
    );
  }

  if (!matchExplanation) {
    return <div>No project selected</div>;
  }

  const tierVisual = MATCH_TIER_COPY[matchExplanation.tier];
  const TierIcon = tierVisual.Icon;
  const matchProjectPhotos = collectMatchProjectPhotos(templateProject);
  const matchIconShapeClass =
    matchExplanation.tier === 'ready_to_start' ? 'rounded-xl' : 'rounded-full';
  const hasMatchPhotos = matchProjectPhotos.length > 0;

  return (
    <div>
      <Card>
        <CardHeader className="shrink-0 p-2 sm:p-3">
          <CardTitle className="font-display text-xl font-semibold leading-tight">
            Project Match
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-2 sm:p-3">
          <section className="space-y-3" aria-label="Project fit recommendation">
            <div
              className={cn(
                'grid gap-3',
                hasMatchPhotos &&
                  'md:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)] md:grid-rows-[auto_1fr] md:items-stretch'
              )}
            >
              <div className="min-w-0 space-y-2 md:col-start-1 md:row-start-1">
                {matchProjectName ? (
                  <p className="font-display text-base font-semibold leading-tight text-foreground sm:text-lg">
                    {matchProjectName}
                  </p>
                ) : null}

                {resolvedProjectDescription ? (
                  <p className="flex gap-2 text-sm text-muted-foreground">
                    <Hammer className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 max-w-prose leading-snug whitespace-pre-line">
                      {resolvedProjectDescription}
                    </span>
                  </p>
                ) : null}
              </div>

              {hasMatchPhotos ? (
                <MatchProjectPhotoGallery
                  photos={matchProjectPhotos}
                  projectName={matchProjectName}
                  className="md:col-start-2 md:row-span-2 md:row-start-1 md:h-full"
                />
              ) : null}

              {displayChallengeItems.length > 0 ? (
                <section
                  className="space-y-2 md:col-start-1 md:row-start-2"
                  aria-label="Project challenges"
                >
                  <p className="text-sm font-medium leading-snug text-foreground">
                    The right match is one you're ready for the challenges
                  </p>
                  <ul className="space-y-2">
                    {displayChallengeItems.map((item) => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-start gap-x-2 gap-y-1 text-sm text-muted-foreground"
                      >
                        <AlertCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-warning-soft"
                          aria-hidden
                        />
                        <span className="min-w-0 leading-snug text-foreground">{item.title}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 shrink-0 px-2 text-[11px]"
                          onClick={() => setLearnMoreChallenge(item)}
                        >
                          Learn more
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>

            <div
              className={`rounded-lg border px-4 py-4 ${tierVisual.cardClass}`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center ${matchIconShapeClass} ${tierVisual.iconWrapClass}`}
                  aria-hidden
                >
                  <TierIcon className="h-6 w-6" strokeWidth={2.25} />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className={`font-display text-xl font-semibold leading-tight sm:text-2xl ${tierVisual.titleClass}`}>
                    {tierVisual.title}
                  </p>
                  <p className={`text-xs leading-snug ${tierVisual.subtitleClass}`}>
                    {tierVisual.subtitle}
                  </p>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 border-t border-border/40 pt-3 text-sm text-foreground">
                <MatchReasonRow axis={matchExplanation.skillAxis} text={matchExplanation.reasonSkill} />
                <MatchReasonRow axis={matchExplanation.effortAxis} text={matchExplanation.reasonEffort} />
              </ul>
            </div>
          </section>

          <Accordion type="single" collapsible defaultValue={undefined} className="w-full rounded-lg border bg-muted/20 px-1.5 sm:px-2">
            <AccordionItem value="project-details" className="border-none">
              <AccordionTrigger className="py-2 text-xs font-semibold hover:no-underline sm:py-2.5 sm:text-sm">
                More project details
              </AccordionTrigger>
              <AccordionContent className="pb-2 pt-0 sm:pb-3">
                {projectVisualizerUnderAccordionHeader}
                {projectDetailsFields}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </CardContent>
      </Card>

      {templateProject && (
        <RiskManagementWindow
          open={riskManagementOpen}
          onOpenChange={setRiskManagementOpen}
          projectId={templateProject.id}
          mode="template"
          readOnly={true}
        />
      )}
      <ProjectVisualizerDialog
        open={projectVisualizerOpen}
        onOpenChange={setProjectVisualizerOpen}
        projectId={templateProject?.id ?? null}
        projectName={currentProjectRun?.customProjectName ?? currentProjectRun?.name ?? templateProject?.name ?? ''}
        phases={templateProject?.phases ?? null}
        typicalProjectSize={typeof rawTypicalProjectSize === 'number' ? rawTypicalProjectSize : null}
        scalingUnit={formattedScalingUnit}
      />
      <Dialog
        open={learnMoreChallenge != null}
        onOpenChange={(open) => {
          if (!open) setLearnMoreChallenge(null);
        }}
      >
        <DialogContent className="max-w-md gap-3 p-4 sm:p-5">
          <DialogHeader className="space-y-1 text-left">
            <DialogTitle className="text-base sm:text-lg">
              {learnMoreChallenge?.title ?? 'Challenge'}
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm whitespace-pre-line">
              {learnMoreChallenge?.detail ?? ''}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
};