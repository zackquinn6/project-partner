import React, { useMemo, useState, useCallback, useEffect } from 'react';
import { Dialog, DialogPortal, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  CheckCircle2,
  Target,
  RefreshCw,
  FileUp,
  Info,
  FileText,
  FileImage,
  File,
} from 'lucide-react';
import { WorkflowStep } from '@/interfaces/Project';
import { ProjectRun } from '@/interfaces/ProjectRun';
import type { ProjectRunUpdate } from '@/contexts/ProjectActionsContext';
import { isStepCompleted } from '@/utils/projectUtils';
import { cn } from '@/lib/utils';
import {
  belowAppHeaderCenteredWindowClasses,
  belowAppHeaderOverlayClasses,
} from '@/utils/responsive';
import {
  mergeQualityControlSettings,
  isOutputInQualityScope,
  type QualityControlSettings
} from '@/utils/qualityControlSettings';
import {
  QUALITY_GOAL_OPTIONS,
  DEFAULT_QUALITY_GOAL,
  isQualityGoal,
  parseQualityGoalColumn,
  qualityGoalLabel,
  type QualityGoal,
} from '@/utils/qualityGoal';
import {
  contributingQualityProjectIds,
  expectedFinishSummariesForGoal,
  loadProjectQualityLevelBundles,
  type ProjectQualityLevelsBundle,
} from '@/utils/projectQualityLevels';
import type { Phase } from '@/interfaces/Project';
import { toast } from 'sonner';
import { PlanningToolWindowHeaderActions } from '@/components/PlanningWizardSteps/PlanningToolWindowHeaderActions';
import { PlanningToolContextBanner } from '@/components/PlanningWizardSteps/PlanningToolContextBanner';
import { PlanningToolKeyTakeawayBanner } from '@/components/PlanningWizardSteps/PlanningToolKeyTakeawayBanner';
import { getPlanningToolById } from '@/components/KickoffSteps/ProjectToolsStep';
import {
  PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME,
  PLANNING_TOOL_WINDOW_HEADER_SURFACE_CLASSNAME,
  PLANNING_TOOL_WINDOW_SECONDARY_STRIP_CLASSNAME,
  PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME,
  PLANNING_TOOL_WINDOW_TITLE_CLASSNAME,
  PLANNING_TOOL_PRIMARY_CTA_CLASSNAME,
} from '@/components/PlanningWizardSteps/planningToolWindowChrome';
import { QualityControlPdfPrinter, type QualityControlPdfRow } from '@/components/QualityControlPdfPrinter';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { SuccessGuaranteePanel } from '@/components/SuccessGuaranteePanel';
import type { SuccessGuaranteeState } from '@/hooks/useSuccessGuarantee';
import { meetsGuaranteeQcSettings } from '@/utils/successGuarantee';
import { QualityGoalImpactPanel } from '@/components/QualityGoalImpactPanel';
import { SpaceQualityConcernPanel } from '@/components/SpaceQualityConcernPanel';
import { assertRunGoalMeetsSpaceConcerns } from '@/utils/qualityGoalSaveGuard';
import {
  acceptanceGoalForSpace,
  loadRunSpaceConcerns,
  type RunSpaceConcern,
} from '@/utils/spaceQualityConcern';
import { resolveOutputAllowance } from '@/utils/outputAllowances';
import type { Output } from '@/interfaces/Project';

/** Hide until Success Guarantee is fully implemented for Quality Control. */
const SHOW_SUCCESS_GUARANTEE_UI = false;

type StepInstance = WorkflowStep & {
  phaseName?: string;
  operationName?: string;
  phaseId?: string;
  operationId?: string;
  spaceId?: string;
};

const OUTPUT_TYPE_LABELS: Record<Output['type'], string> = {
  none: 'Unclassified',
  'major-aesthetics': 'Appearance',
  'performance-durability': 'Strength and durability',
  safety: 'Safety',
};

type OutputResultField = 'measured' | 'notes';

function OutputResultInput({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string | undefined;
  onSave: (value: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      aria-label={label}
      className="h-8 text-xs"
      value={draft ?? value ?? ''}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft == null) return;
        const next = draft.trim();
        if (next === (value ?? '')) {
          setDraft(null);
          return;
        }
        void onSave(next).finally(() => setDraft(null));
      }}
    />
  );
}

type QualityOutputRow = {
  key: string;
  phaseName: string;
  operationStepName: string;
  stepId: string;
  spaceId?: string;
  outputId: string;
  outputName: string;
  outputType: string;
  isComplete: boolean;
  output: Output;
};

type QualityControlDocumentEntry = {
  name: string;
  storage_path: string;
  uploaded_at: string;
};

function iconForDocumentName(fileName: string) {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return FileImage;
  if (ext === 'pdf' || ext === 'txt') return FileText;
  return File;
}

interface QualityCheckWindowProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called on Save and Close only, so Cancel never completes the planning tool. */
  onPlanningToolSaved?: () => void;
  appTitle: string;
  projectRun: ProjectRun | null | undefined;
  updateProjectRun: (update: ProjectRunUpdate) => Promise<void>;
  steps: StepInstance[];
  completedSteps: Set<string>;
  checkedOutputs: Record<string, Set<string>>;
  onJumpToStep: (stepId: string, spaceId?: string | null) => void;
  onToggleOutputComplete: (stepId: string, outputId: string) => void;
  onRefresh?: () => void;
  userDisplayName: string;
  /** When true for an open cycle, the settings accordion starts expanded (e.g. opened from Planning Studio). */
  expandSettingsAccordionWhenOpen?: boolean;
  guarantee: SuccessGuaranteeState;
  onStartRecovery?: () => void;
}

export function QualityCheckWindow({
  open,
  onOpenChange,
  appTitle,
  projectRun,
  updateProjectRun,
  steps,
  completedSteps,
  checkedOutputs,
  onJumpToStep,
  onToggleOutputComplete,
  onRefresh,
  userDisplayName,
  onPlanningToolSaved,
  expandSettingsAccordionWhenOpen = false,
  guarantee,
  onStartRecovery,
}: QualityCheckWindowProps) {
  const { user } = useAuth();
  /** Settings change awaiting confirmation because it would end guarantee coverage. */
  const [pendingCoverageEndingSettings, setPendingCoverageEndingSettings] =
    useState<QualityControlSettings | null>(null);
  const [showOnlyIncomplete, setShowOnlyIncomplete] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingDocument, setUploadingDocument] = useState(false);
  /** Open accordion item values: `qc-settings`, `qc-table` (multiple allowed). */
  const [accordionOpenValues, setAccordionOpenValues] = useState<string[]>([]);

  const settings = useMemo(
    () => mergeQualityControlSettings(projectRun?.quality_control_settings),
    [projectRun?.quality_control_settings]
  );

  const [localRequirePhotos, setLocalRequirePhotos] = useState(settings.require_photos_per_step);
  const [localRequireAllOutputs, setLocalRequireAllOutputs] = useState(settings.require_all_outputs);
  const [localQualityGoal, setLocalQualityGoal] = useState<QualityGoal>(
    () => parseQualityGoalColumn(projectRun?.initial_quality_goal) ?? DEFAULT_QUALITY_GOAL
  );
  const [savingQualityGoal, setSavingQualityGoal] = useState(false);
  const [expectedLevelBundles, setExpectedLevelBundles] = useState<
    ProjectQualityLevelsBundle[]
  >([]);
  const [spaceConcerns, setSpaceConcerns] = useState<RunSpaceConcern[]>([]);
  const [spaceConcernError, setSpaceConcernError] = useState<string | null>(null);

  useEffect(() => {
    setLocalRequirePhotos(settings.require_photos_per_step);
    setLocalRequireAllOutputs(settings.require_all_outputs);
  }, [settings.require_photos_per_step, settings.require_all_outputs, projectRun?.id]);

  useEffect(() => {
    setLocalQualityGoal(
      parseQualityGoalColumn(projectRun?.initial_quality_goal) ?? DEFAULT_QUALITY_GOAL
    );
  }, [projectRun?.id, projectRun?.initial_quality_goal]);

  useEffect(() => {
    let cancelled = false;
    const hostId = projectRun?.projectId;
    const phases = (Array.isArray(projectRun?.phases) ? projectRun.phases : []) as Phase[];
    const ids = contributingQualityProjectIds(hostId, phases);
    if (ids.length === 0 && !projectRun?.id) {
      setExpectedLevelBundles([]);
      return;
    }
    void loadProjectQualityLevelBundles(ids, { projectRunId: projectRun?.id })
      .then((rows) => {
        if (!cancelled) setExpectedLevelBundles(rows);
      })
      .catch((e) => {
        console.error(e);
        if (!cancelled) setExpectedLevelBundles([]);
      });
    if (projectRun?.id) {
      setSpaceConcernError(null);
      void loadRunSpaceConcerns(projectRun.id)
        .then((rows) => {
          if (!cancelled) setSpaceConcerns(rows);
        })
        .catch((e) => {
          console.error(e);
          if (!cancelled) {
            setSpaceConcerns([]);
            setSpaceConcernError(
              e instanceof Error ? e.message : 'Space finish standards could not be loaded.',
            );
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [projectRun?.id, projectRun?.projectId, projectRun?.phases]);

  const expectedFinishRows = useMemo(
    () => expectedFinishSummariesForGoal(expectedLevelBundles, localQualityGoal),
    [expectedLevelBundles, localQualityGoal],
  );

  useEffect(() => {
    if (open) {
      setAccordionOpenValues(
        expandSettingsAccordionWhenOpen ? ['qc-settings'] : ['qc-table']
      );
    }
  }, [open, expandSettingsAccordionWhenOpen]);

  const advanceToChecklistAfterSettings = useCallback(() => {
    window.setTimeout(() => {
      setAccordionOpenValues((prev) => {
        if (!prev.includes('qc-settings')) return prev;
        return ['qc-table'];
      });
    }, 280);
  }, []);

  const persistSettings = useCallback(
    async (next: QualityControlSettings) => {
      if (!projectRun) {
        toast.error('No active project run');
        return;
      }
      setSavingSettings(true);
      try {
        await updateProjectRun((current) => ({
          ...current,
          quality_control_settings: next
        }));
        advanceToChecklistAfterSettings();
              } catch (e) {
        console.error(e);
        toast.error('Failed to save settings');
      } finally {
        setSavingSettings(false);
      }
    },
    [projectRun, updateProjectRun, advanceToChecklistAfterSettings]
  );

  const applySettingsChange = (next: QualityControlSettings) => {
    if (guarantee.coverage.status === 'covered' && !meetsGuaranteeQcSettings(next)) {
      setPendingCoverageEndingSettings(next);
      return;
    }
    setLocalRequirePhotos(next.require_photos_per_step);
    setLocalRequireAllOutputs(next.require_all_outputs);
    void persistSettings(next);
  };

  const confirmCoverageEndingSettings = async () => {
    if (!pendingCoverageEndingSettings) return;
    const next = pendingCoverageEndingSettings;
    setPendingCoverageEndingSettings(null);
    setLocalRequirePhotos(next.require_photos_per_step);
    setLocalRequireAllOutputs(next.require_all_outputs);
    await persistSettings(next);
    await guarantee.refresh();
  };

  const onRequirePhotosChange = (checked: boolean) => {
    applySettingsChange({
      require_photos_per_step: checked,
      require_all_outputs: localRequireAllOutputs
    });
  };

  const onRequireAllOutputsChange = (requireAll: boolean) => {
    applySettingsChange({
      require_photos_per_step: localRequirePhotos,
      require_all_outputs: requireAll
    });
  };

  const onQualityGoalChange = (value: string) => {
    if (!isQualityGoal(value) || !projectRun) return;
    const previous = localQualityGoal;
    setLocalQualityGoal(value);
    setSavingQualityGoal(true);
    void assertRunGoalMeetsSpaceConcerns(projectRun.id, value)
      .then(() =>
        updateProjectRun((current) => ({
          ...current,
          initial_quality_goal: value,
          updatedAt: new Date(),
        })),
      )
      .catch((e) => {
        console.error(e);
        setLocalQualityGoal(previous);
        toast.error(e instanceof Error ? e.message : 'Failed to save quality goal');
      })
      .finally(() => {
        setSavingQualityGoal(false);
      });
  };

  const saveOutputResult = (rowKey: string, field: OutputResultField, value: string) =>
    updateProjectRun((current) => {
      const { [field]: _previous, ...rest } = current.output_check_results?.[rowKey] ?? {};
      return {
        ...current,
        output_check_results: {
          ...current.output_check_results,
          [rowKey]: value ? { ...rest, [field]: value } : rest,
        },
      };
    });

  const outputRows = useMemo<QualityOutputRow[]>(() => {
    const qc = mergeQualityControlSettings(projectRun?.quality_control_settings);
    const rows: QualityOutputRow[] = [];
    const seen = new Set<string>();

    for (const step of steps) {
      const stepOutputs = Array.isArray(step.outputs) ? step.outputs : [];
      if (stepOutputs.length === 0) continue;

      const stepIsComplete = isStepCompleted(completedSteps, step.id, step.spaceId ?? null);
      const checkedSet = checkedOutputs[step.id] || new Set<string>();

      for (const output of stepOutputs) {
        if (!isOutputInQualityScope(output, qc.require_all_outputs)) continue;

        const spaceId = step.spaceId ?? undefined;
        const rowKey = `${step.id}:${spaceId ?? 'global'}:${output.id}`;
        if (seen.has(rowKey)) continue;
        seen.add(rowKey);

        const outputMarked = checkedSet.has(output.id);
        const isComplete = stepIsComplete || outputMarked;

        rows.push({
          key: rowKey,
          phaseName: typeof step.phaseName === 'string' ? step.phaseName : '',
          operationStepName: step.step,
          stepId: step.id,
          spaceId,
          outputId: output.id,
          outputName: output.name,
          outputType: output.type,
          output,
          isComplete
        });
      }
    }

    rows.sort((a, b) => {
      const ap = a.phaseName || '';
      const bp = b.phaseName || '';
      if (ap !== bp) return ap.localeCompare(bp);
      if (a.operationStepName !== b.operationStepName) {
        return a.operationStepName.localeCompare(b.operationStepName);
      }
      return a.outputName.localeCompare(b.outputName);
    });

    return rows;
  }, [steps, completedSteps, checkedOutputs, projectRun?.quality_control_settings]);

  const displayRows = useMemo(
    () =>
      outputRows.map((r) => {
        const space = spaceConcerns.find((s) => s.id === r.spaceId);
        const goal = acceptanceGoalForSpace(localQualityGoal, space?.quality_concern);
        const resolved = resolveOutputAllowance(r.output, goal, {
          requireByQuality: Boolean(r.output.allowancesByQuality),
        });
        const typeLabel = OUTPUT_TYPE_LABELS[r.output.type];
        return {
          ...r,
          spaceName: space?.space_name,
          outputTypeLabel: typeLabel,
          description: r.output.description,
          requirement:
            r.output.requirement && r.output.requirement !== r.output.description
              ? r.output.requirement
              : undefined,
          qualityChecks: r.output.qualityChecks,
          allowance:
            resolved.status === 'resolved' || resolved.status === 'legacy'
              ? resolved.text
              : undefined,
          allowanceError: resolved.status === 'missing' ? resolved.error : undefined,
          referenceSpecification: r.output.referenceSpecification,
        };
      }),
    [outputRows, spaceConcerns, localQualityGoal]
  );

  const visibleRows = useMemo(
    () => (showOnlyIncomplete ? displayRows.filter((r) => !r.isComplete) : displayRows),
    [displayRows, showOnlyIncomplete]
  );

  const incompleteCount = outputRows.filter((r) => !r.isComplete).length;

  const pdfRows = useMemo<QualityControlPdfRow[]>(
    () =>
      displayRows.map((r) => ({
        key: r.key,
        phaseName: r.phaseName,
        operationStepName: r.operationStepName,
        outputName: r.outputName,
        outputType: r.outputType,
        outputTypeLabel: r.outputTypeLabel,
        description: r.description,
        requirement: r.requirement,
        qualityChecks: r.qualityChecks,
        allowance: r.allowance,
        allowanceError: r.allowanceError,
        referenceSpecification: r.referenceSpecification,
        isComplete: r.isComplete
      })),
    [displayRows]
  );

  const projectDisplayName = projectRun
    ? projectRun.customProjectName?.trim() || projectRun.name?.trim() || projectRun.id
    : '';

  const qualityDocuments = useMemo((): QualityControlDocumentEntry[] => {
    const ir = projectRun?.issue_reports;
    if (!ir || typeof ir !== 'object' || Array.isArray(ir)) return [];
    const raw = (ir as Record<string, unknown>).quality_control_documents;
    if (!Array.isArray(raw)) return [];
    return raw.filter((d): d is QualityControlDocumentEntry => {
      if (!d || typeof d !== 'object') return false;
      const o = d as Record<string, unknown>;
      return (
        typeof o.name === 'string' &&
        typeof o.storage_path === 'string' &&
        typeof o.uploaded_at === 'string'
      );
    });
  }, [projectRun?.issue_reports]);

  const openQualityDocument = useCallback(async (doc: QualityControlDocumentEntry) => {
    const { data, error } = await supabase.storage
      .from('project-photos')
      .createSignedUrl(doc.storage_path, 3600);
    if (error || !data?.signedUrl) {
      toast.error('Could not open document');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }, []);

  const handleDocumentUpload = useCallback(async (file: File | null) => {
    if (!file) return;
    if (!projectRun) {
      toast.error('No active project run');
      return;
    }
    if (!user) {
      toast.error('You must be signed in');
      return;
    }

    setUploadingDocument(true);
    try {
      const extension = file.name.split('.').pop()?.toLowerCase();
      if (!extension) {
        toast.error('Invalid file name');
        return;
      }

      const safeExtension = extension.replace(/[^a-z0-9]/g, '');
      const safeFileStem = file.name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const safeUserId = user.id.replace(/[^a-zA-Z0-9-]/g, '');
      const safeProjectRunId = projectRun.id.replace(/[^a-zA-Z0-9-]/g, '');
      const storagePath = `${safeUserId}/${safeProjectRunId}/documents/${Date.now()}-${safeFileStem}.${safeExtension}`;

      const { error: uploadError } = await supabase.storage
        .from('project-photos')
        .upload(storagePath, file, { upsert: false });
      if (uploadError) throw uploadError;

      await updateProjectRun((current) => {
        const existingIssueReports: Record<string, unknown> =
          current.issue_reports && typeof current.issue_reports === 'object'
            ? (current.issue_reports as unknown as Record<string, unknown>)
            : {};
        const maybeDocuments = existingIssueReports.quality_control_documents;
        return {
          ...current,
          issue_reports: {
            ...existingIssueReports,
            quality_control_documents: [
              ...(Array.isArray(maybeDocuments) ? maybeDocuments : []),
              {
                name: file.name,
                storage_path: storagePath,
                uploaded_at: new Date().toISOString()
              }
            ]
          } as unknown as ProjectRun['issue_reports']
        };
      });

          } catch (e) {
      console.error('Failed to upload quality document', e);
      toast.error('Failed to upload document');
    } finally {
      setUploadingDocument(false);
    }
  }, [projectRun, updateProjectRun, user]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        {open && (
          <div
            className={cn(
              'bg-black/60 backdrop-blur-md fixed inset-0 z-[90] transition-opacity duration-200',
              belowAppHeaderOverlayClasses
            )}
            aria-hidden="true"
          />
        )}
        <div
          data-dialog-content
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'fixed inset-0 z-[91] md:fixed',
            belowAppHeaderCenteredWindowClasses,
            'bg-background md:border md:rounded-lg shadow-lg',
            'flex flex-col overflow-hidden'
          )}
        >
          <DialogHeader
            className={cn(
              PLANNING_TOOL_WINDOW_HEADER_SURFACE_CLASSNAME,
              'flex shrink-0 flex-row items-start justify-between gap-3'
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
                <DialogTitle
                  className={cn(PLANNING_TOOL_WINDOW_TITLE_CLASSNAME, 'truncate')}
                >
                  Quality
                </DialogTitle>
                <TooltipProvider delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted"
                        aria-label="Document upload help"
                      >
                        <Info className="h-4 w-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent
                      side="bottom"
                      sideOffset={8}
                      className="z-[100] max-w-xs text-xs"
                    >
                      Upload reference documents for this run, such as manufacturer manuals, permits,
                      inspection records, or design documents.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <DialogDescription className={PLANNING_TOOL_WINDOW_SUBTITLE_CLASSNAME}>
                {getPlanningToolById('quality_control').purpose}
              </DialogDescription>
            </div>
            <PlanningToolWindowHeaderActions
              className="flex-shrink-0"
              onCancel={() => onOpenChange(false)}
              onSaveAndClose={() => {
                onPlanningToolSaved?.();
                onOpenChange(false);
              }}
            />
          </DialogHeader>

          <div className="px-4 pt-3 md:px-6">
            <PlanningToolKeyTakeawayBanner
              takeaway={getPlanningToolById('quality_control').keyTakeaway}
            />
          </div>

          {(projectRun || onRefresh) ? (
            <div
              className={cn(
                PLANNING_TOOL_WINDOW_SECONDARY_STRIP_CLASSNAME,
                'flex flex-wrap items-center gap-3'
              )}
            >
              {projectRun ? (
                <>
                  <QualityControlPdfPrinter
                    rows={pdfRows}
                    reportTitle={appTitle}
                    projectName={projectDisplayName}
                    userDisplayName={userDisplayName}
                  />
                  <div className="relative">
                    <input
                      id="quality-doc-upload-input"
                      type="file"
                      className="sr-only"
                      accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp"
                      onChange={(event) => {
                        const nextFile = event.target.files?.[0] ?? null;
                        void handleDocumentUpload(nextFile);
                        event.currentTarget.value = '';
                      }}
                      disabled={uploadingDocument || !projectRun}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        const input = document.getElementById(
                          'quality-doc-upload-input'
                        ) as HTMLInputElement | null;
                        input?.click();
                      }}
                      disabled={uploadingDocument || !projectRun}
                      className="flex h-9 items-center gap-2 px-4 text-sm font-medium"
                    >
                      <FileUp className="h-4 w-4 shrink-0" />
                      {uploadingDocument ? 'Uploading...' : 'Upload Documents'}
                    </Button>
                  </div>
                </>
              ) : null}
              {onRefresh ? (
                <TooltipProvider delayDuration={150}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={onRefresh}
                        aria-label={`Refresh ${appTitle}`}
                        className="h-8 w-8"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent
                      side="bottom"
                      sideOffset={8}
                      className="z-[100] max-w-xs text-xs"
                    >
                      Recompute outputs from the current project run.
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              ) : null}
            </div>
          ) : null}

          <PlanningToolContextBanner projectRun={projectRun} />

          <div
            className={cn(
              'min-h-0 flex-1 space-y-4 overflow-y-auto',
              PLANNING_TOOL_WINDOW_CONTENT_PADDING_CLASSNAME
            )}
          >
            <Accordion
              type="multiple"
              value={accordionOpenValues}
              onValueChange={setAccordionOpenValues}
              className="w-full space-y-3"
            >
              <AccordionItem value="qc-settings" className="mb-3 rounded-lg border px-3">
                <AccordionTrigger className="text-sm font-semibold py-3 hover:no-underline">
                  Quality Control Settings
                </AccordionTrigger>
                <AccordionContent className="space-y-5 pb-4 pt-0">
                    <div className="space-y-3 rounded-md border bg-muted/30 p-3">
                      <div className="space-y-1">
                        <Label className="text-sm font-medium">Quality goal</Label>
                        {expectedFinishRows.length > 0 ? (
                          <div className="space-y-1 text-xs text-muted-foreground">
                            <p>Expected {qualityGoalLabel(localQualityGoal)} finish:</p>
                            <ul className="list-disc space-y-1 pl-4">
                              {expectedFinishRows.map((row) => (
                                <li key={row.projectName}>
                                  <span className="font-medium text-foreground/80">
                                    {row.projectName}:
                                  </span>{' '}
                                  {row.outcome_summary}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                      <RadioGroup
                        value={localQualityGoal}
                        onValueChange={onQualityGoalChange}
                        disabled={savingQualityGoal || !projectRun}
                        className="grid grid-cols-3 gap-2"
                      >
                        {QUALITY_GOAL_OPTIONS.map((option) => (
                          <Label
                            key={option.value}
                            htmlFor={`qc-quality-goal-${option.value}`}
                            className={cn(
                              'relative flex cursor-pointer items-center justify-center rounded-md border px-2 py-2 text-sm font-medium transition-colors',
                              localQualityGoal === option.value
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-border bg-background text-muted-foreground hover:bg-muted/40',
                              (savingQualityGoal || !projectRun) && 'pointer-events-none opacity-60'
                            )}
                          >
                            <RadioGroupItem
                              value={option.value}
                              id={`qc-quality-goal-${option.value}`}
                              className="sr-only"
                            />
                            {option.label}
                          </Label>
                        ))}
                      </RadioGroup>
                    </div>

                    <QualityGoalImpactPanel
                      draftGoal={localQualityGoal}
                      hostProjectId={projectRun?.projectId}
                      projectRunId={projectRun?.id}
                      phases={
                        (Array.isArray(projectRun?.phases) ? projectRun.phases : []) as Phase[]
                      }
                    />

                    {projectRun?.id ? (
                      <SpaceQualityConcernPanel
                        projectRunId={projectRun.id}
                        hostProjectId={projectRun.projectId}
                        phases={
                          (Array.isArray(projectRun.phases) ? projectRun.phases : []) as Phase[]
                        }
                        runGoal={localQualityGoal}
                      />
                    ) : null}

                    <div className="flex items-start gap-3 rounded-md border bg-muted/30 p-3">
                      <Checkbox
                        id="qc-require-photos"
                        checked={localRequirePhotos}
                        disabled={savingSettings || !projectRun}
                        onCheckedChange={(v) => onRequirePhotosChange(v === true)}
                      />
                      <div className="space-y-1">
                        <Label htmlFor="qc-require-photos" className="text-sm font-medium cursor-pointer">
                          Require photos each step
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          Users must upload at least one photo tagged to the current step before marking it complete.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3 rounded-md border bg-muted/30 p-3">
                      <div className="flex items-center justify-between gap-4">
                        <div className="space-y-1 min-w-0">
                          <Label htmlFor="qc-all-outputs" className="text-sm font-medium">
                            Output completion requirement
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            {localRequireAllOutputs
                              ? 'All outputs on each step must be checked off before the step can be completed.'
                              : 'Only critical outputs (non-“none” types: aesthetics, performance, safety) are required.'}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground whitespace-nowrap">Critical only</span>
                            <Switch
                              id="qc-all-outputs"
                              checked={localRequireAllOutputs}
                              disabled={savingSettings || !projectRun}
                              onCheckedChange={onRequireAllOutputsChange}
                            />
                            <span className="text-xs text-muted-foreground whitespace-nowrap">All outputs</span>
                          </div>
                        </div>
                      </div>
                    </div>
                </AccordionContent>
              </AccordionItem>

              {SHOW_SUCCESS_GUARANTEE_UI ? (
                <AccordionItem value="qc-guarantee" className="mb-3 rounded-lg border px-3">
                  <AccordionTrigger className="text-sm font-semibold py-3 hover:no-underline">
                    Success guarantee
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 pt-0">
                    {projectRun ? (
                      <SuccessGuaranteePanel
                        projectRun={projectRun}
                        updateProjectRun={updateProjectRun}
                        guarantee={guarantee}
                        onStartRecovery={onStartRecovery}
                      />
                    ) : null}
                  </AccordionContent>
                </AccordionItem>
              ) : null}

              <AccordionItem value="qc-table" className="rounded-lg border px-3">
                <AccordionTrigger className="text-sm font-semibold py-3 hover:no-underline">
                  Output checklist
                </AccordionTrigger>
                <AccordionContent className="space-y-4 pb-4 pt-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="secondary" className="text-xs">
                        {incompleteCount} incomplete / {outputRows.length} listed
                      </Badge>
                      <Button
                        type="button"
                        variant={showOnlyIncomplete ? 'default' : 'outline'}
                        size="sm"
                        className="text-xs h-8"
                        onClick={() => setShowOnlyIncomplete((v) => !v)}
                      >
                        Show only incomplete
                      </Button>
                    </div>

                    {spaceConcernError ? (
                      <p className="text-sm text-destructive">{spaceConcernError}</p>
                    ) : null}

                    {visibleRows.length === 0 ? (
                      <div className="p-6 text-center text-sm text-muted-foreground border rounded-lg">
                        {outputRows.length === 0
                          ? 'No outputs match the current scope (try requiring all outputs in settings).'
                          : 'No incomplete outputs - turn off “Show only incomplete” to see every row.'}
                      </div>
                    ) : (
                      <div className="rounded-lg border overflow-hidden overflow-x-auto">
                        <Table className="block md:table">
                          <TableHeader className="hidden md:table-header-group">
                            <TableRow>
                              <TableHead className="min-w-[10rem] max-w-[18rem]">Phase &amp; step</TableHead>
                              <TableHead>Output</TableHead>
                              <TableHead className="w-32">Type</TableHead>
                              <TableHead className="w-28">Status</TableHead>
                              <TableHead className="min-w-[8rem]">Measured</TableHead>
                              <TableHead className="min-w-[12rem]">Notes</TableHead>
                              <TableHead className="w-[200px]">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody className="block md:table-row-group">
                            {visibleRows.map((row) => (
                              <TableRow key={row.key} className="flex flex-col gap-2 p-3 md:table-row md:p-0">
                                <TableCell className="block p-0 align-top md:table-cell md:p-4">
                                  <div className="text-sm font-medium leading-snug">{row.phaseName || '-'}</div>
                                  <div className="text-xs text-muted-foreground leading-snug mt-0.5">
                                    {row.operationStepName}
                                    {row.spaceName ? ` - ${row.spaceName}` : null}
                                  </div>
                                </TableCell>
                                <TableCell className="block p-0 align-top text-sm font-medium md:table-cell md:min-w-[16rem] md:p-4">
                                  <div>{row.outputName}</div>
                                  {row.description ? (
                                    <p className="mt-1 text-xs font-normal text-muted-foreground">{row.description}</p>
                                  ) : null}
                                  {row.requirement ? (
                                    <p className="mt-1 text-xs font-normal text-muted-foreground">{row.requirement}</p>
                                  ) : null}
                                  {row.qualityChecks ? (
                                    <p className="mt-1 text-xs font-normal">
                                      <span className="font-medium">How to check: </span>
                                      {row.qualityChecks}
                                    </p>
                                  ) : null}
                                  {row.allowanceError ? (
                                    <p className="mt-1 text-xs text-destructive">{row.allowanceError}</p>
                                  ) : null}
                                  {row.allowance ? (
                                    <p className="mt-1 text-xs font-normal text-muted-foreground">
                                      <span className="font-medium">Acceptance: </span>
                                      {row.allowance}
                                    </p>
                                  ) : null}
                                  {row.referenceSpecification ? (
                                    <details className="mt-1 text-xs font-normal text-muted-foreground">
                                      <summary className="cursor-pointer">Optional reference</summary>
                                      <p className="mt-1">{row.referenceSpecification}</p>
                                    </details>
                                  ) : null}
                                </TableCell>
                                <TableCell className="block p-0 align-top md:table-cell md:p-4">
                                  <Badge variant="outline" className="text-[10px]">
                                    {row.outputTypeLabel}
                                  </Badge>
                                </TableCell>
                                <TableCell className="block p-0 align-top md:table-cell md:p-4">
                                  {row.isComplete ? (
                                    <Badge className={`${PLANNING_TOOL_PRIMARY_CTA_CLASSNAME} text-xs`}>Complete</Badge>
                                  ) : (
                                    <Badge variant="secondary" className="text-xs">
                                      Incomplete
                                    </Badge>
                                  )}
                                </TableCell>
                                {(['measured', 'notes'] as const).map((field) => (
                                  <TableCell key={field} className="hidden align-top md:table-cell md:p-4">
                                    <OutputResultInput
                                      label={`${field === 'measured' ? 'Measured value' : 'Notes'} for ${row.outputName}${row.spaceName ? `, ${row.spaceName}` : ''}`}
                                      value={projectRun?.output_check_results?.[row.key]?.[field]}
                                      onSave={(value) => saveOutputResult(row.key, field, value)}
                                    />
                                  </TableCell>
                                ))}
                                <TableCell className="block p-0 align-top md:table-cell md:p-4">
                                  {!row.isComplete ? (
                                    <div className="flex items-center gap-2">
                                      <TooltipProvider delayDuration={150}>
                                        <Tooltip>
                                          <TooltipTrigger asChild>
                                            <Button
                                              type="button"
                                              variant="outline"
                                              size="icon"
                                              className="h-11 w-11 md:h-8 md:w-8"
                                              onClick={() => {
                                                onJumpToStep(row.stepId, row.spaceId ?? null);
                                                onOpenChange(false);
                                              }}
                                              aria-label="Jump to step"
                                            >
                                              <Target className="w-4 h-4" />
                                            </Button>
                                          </TooltipTrigger>
                                          <TooltipContent className="max-w-xs text-xs">
                                            Open this step in the workflow.
                                          </TooltipContent>
                                        </Tooltip>
                                      </TooltipProvider>
                                      <Button
                                        type="button"
                                        variant="default"
                                        className={`${PLANNING_TOOL_PRIMARY_CTA_CLASSNAME} h-11 flex-1 text-xs md:h-8 md:flex-none`}
                                        onClick={() => onToggleOutputComplete(row.stepId, row.outputId)}
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                                        Mark complete
                                      </Button>
                                    </div>
                                  ) : (
                                    <span className="hidden text-xs text-muted-foreground md:inline">-</span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="qc-documents" className="rounded-lg border px-3">
                <AccordionTrigger className="text-sm font-semibold py-3 hover:no-underline">
                  Document Viewer
                </AccordionTrigger>
                <AccordionContent className="space-y-3 pb-4 pt-0">
                  {qualityDocuments.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No documents uploaded yet. Use Upload Documents above to add manuals, permits, or
                      other files.
                    </p>
                  ) : (
                    <TooltipProvider delayDuration={150}>
                      <div className="flex flex-wrap gap-3">
                        {qualityDocuments.map((doc) => {
                          const Icon = iconForDocumentName(doc.name);
                          return (
                            <Tooltip key={`${doc.storage_path}-${doc.uploaded_at}`}>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  className="flex h-14 w-14 flex-col items-center justify-center rounded-lg border bg-muted/40 p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  onClick={() => void openQualityDocument(doc)}
                                  aria-label={`Open ${doc.name}`}
                                >
                                  <Icon className="h-7 w-7 shrink-0" aria-hidden />
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="bottom" className="max-w-xs text-xs">
                                <p className="font-medium">{doc.name}</p>
                                <p className="text-muted-foreground">
                                  {new Date(doc.uploaded_at).toLocaleString()}
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </div>
                    </TooltipProvider>
                  )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </div>
      </DialogPortal>

      <AlertDialog
        open={pendingCoverageEndingSettings !== null}
        onOpenChange={(next) => {
          if (!next) setPendingCoverageEndingSettings(null);
        }}
      >
        <AlertDialogContent className="z-[100]">
          <AlertDialogHeader>
            <AlertDialogTitle>End guarantee coverage?</AlertDialogTitle>
            <AlertDialogDescription>
              The success guarantee needs photos and every output on each step. Turning this off
              ends coverage for this run, and it cannot be restored.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it on</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmCoverageEndingSettings();
              }}
            >
              Turn off and end coverage
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
