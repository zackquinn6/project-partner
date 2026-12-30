import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { FileText, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { projectRunFromSupabaseRow } from '@/utils/projectRunFromSupabaseRow';
import { filterPhasesForQualityGoal, parseQualityGoalColumn } from '@/utils/qualityGoal';

type Mode = 'user' | 'admin';

/** Reserved notes_data key for notes not tagged to a workflow step. */
export const GENERAL_NOTES_STEP_ID = '__general__';

type StepOption = {
  id: string;
  step: string;
  phaseName?: string;
  operationName?: string;
};

interface NotesGalleryProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectRunId?: string;
  projectId?: string;
  mode?: Mode;
  title?: string;
  initialStepId?: string;
}

export function NotesGallery({
  open,
  onOpenChange,
  projectRunId,
  mode = 'user',
  title = 'Project Notes',
  initialStepId
}: NotesGalleryProps) {
  const { user } = useAuth();

  const isWorkflowNotes = mode === 'user' && !!projectRunId;

  const [availableSteps, setAvailableSteps] = useState<StepOption[]>([]);
  const [notesData, setNotesData] = useState<Record<string, string>>({});

  const [selectedStepId, setSelectedStepId] = useState<string>('');
  const [draft, setDraft] = useState<string>('');

  const [loadingSteps, setLoadingSteps] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);

  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const dirtyRef = useRef(false);
  const savePromiseRef = useRef<Promise<boolean> | null>(null);
  const draftRef = useRef('');
  const selectedStepIdRef = useRef('');
  const notesDataRef = useRef<Record<string, string>>({});

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    selectedStepIdRef.current = selectedStepId;
  }, [selectedStepId]);

  useEffect(() => {
    notesDataRef.current = notesData;
  }, [notesData]);

  const getStepDisplayName = (step: StepOption) => {
    const parts = [step.phaseName, step.operationName, step.step].filter(Boolean);
    return parts.length ? parts.join(' > ') : step.id;
  };

  const fetchAvailableSteps = async (): Promise<StepOption[]> => {
    if (!projectRunId) return;
    setLoadingSteps(true);
    try {
      const { data: projectRun, error } = await supabase
        .from('project_runs')
        .select('id, phases, initial_quality_goal, completed_steps')
        .eq('id', projectRunId)
        .single();

      if (error) throw error;

      const run = projectRunFromSupabaseRow(projectRun);
      if (!run) {
        throw new Error('Project run could not be read for notes.');
      }
      const qualityGoal = parseQualityGoalColumn(run.initial_quality_goal);
      const phases = qualityGoal
        ? filterPhasesForQualityGoal(run.phases, qualityGoal, run.completedSteps)
        : run.phases;
      const steps: StepOption[] = phases.flatMap((phase) =>
        phase.operations.flatMap((operation) =>
          operation.steps.map((step) => ({
            id: step.id,
            step: step.step,
            phaseName: phase.name,
            operationName: operation.name,
          }))
        )
      );

      setAvailableSteps(steps);
      return steps;
    } catch (err) {
      console.error('Error fetching available steps:', err);
      toast.error('Failed to load steps for notes');
      return [];
    } finally {
      setLoadingSteps(false);
    }
  };

  const fetchNotesData = async (): Promise<Record<string, string>> => {
    if (!projectRunId || !user) return {};
    setLoadingNotes(true);
    try {
      const { data, error } = await supabase
        .from('project_runs')
        .select('notes_data')
        .eq('id', projectRunId)
        .eq('user_id', user.id)
        .single();

      if (error) throw error;

      const nextNotesData = (data?.notes_data ?? {}) as Record<string, string>;
      setNotesData(nextNotesData);
      return nextNotesData;
    } catch (err) {
      console.error('Error fetching notes:', err);
      toast.error('Failed to load existing notes');
      return {};
    } finally {
      setLoadingNotes(false);
    }
  };

  /** Returns false only when the note could not be saved. */
  const saveNow = useCallback(async (): Promise<boolean> => {
    if (!projectRunId || !user) return true;
    if (savePromiseRef.current) await savePromiseRef.current;

    const stepId = selectedStepIdRef.current;
    if (!stepId || !dirtyRef.current) return true;

    const text = draftRef.current;
    const write = async (): Promise<boolean> => {
      setSaving(true);
      try {
        const nextNotesData = {
          ...notesDataRef.current,
          [stepId]: text
        };

        const { error } = await supabase
          .from('project_runs')
          .update({ notes_data: nextNotesData })
          .eq('id', projectRunId)
          .eq('user_id', user.id);

        if (error) throw error;

        notesDataRef.current = nextNotesData;
        setNotesData(nextNotesData);
        // Anything typed while the save was running is still waiting for the next one.
        const stillDirty = draftRef.current !== text;
        dirtyRef.current = stillDirty;
        setDirty(stillDirty);
        return true;
      } catch (err) {
        console.error('Error saving notes:', err);
        toast.error('Failed to save notes');
        return false;
      } finally {
        savePromiseRef.current = null;
        setSaving(false);
      }
    };

    savePromiseRef.current = write();
    return savePromiseRef.current;
  }, [projectRunId, user]);

  // Load steps + notes when the dialog opens.
  useEffect(() => {
    if (!open) return;
    if (!isWorkflowNotes) return;
    if (!user) return;

    setAvailableSteps([]);
    setNotesData({});
    setSelectedStepId(GENERAL_NOTES_STEP_ID);
    setDraft('');
    setDirty(false);

    const run = async () => {
      const steps = await fetchAvailableSteps();
      const notes = await fetchNotesData();
      const stepId =
        initialStepId && steps.some(s => s.id === initialStepId)
          ? initialStepId
          : GENERAL_NOTES_STEP_ID;
      setSelectedStepId(stepId);
      setDraft(typeof notes[stepId] === 'string' ? notes[stepId] : '');
    };

    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, projectRunId, user?.id, isWorkflowNotes, initialStepId]);

  // Autosave every 10 seconds.
  useEffect(() => {
    if (!open) return;
    if (!isWorkflowNotes) return;
    const interval = window.setInterval(() => {
      if (!dirtyRef.current) return;
      void saveNow();
    }, 10_000);

    return () => window.clearInterval(interval);
  }, [open, isWorkflowNotes, saveNow]);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpenChange(true);
      return;
    }

    // Save immediately, then close. Keeping the dialog open until save completes prevents data loss.
    void (async () => {
      if (await saveNow()) onOpenChange(false);
    })();
  };

  const handleStepChange = async (nextStepId: string) => {
    if (nextStepId === selectedStepId) return;
    if (!(await saveNow())) return;
    setSelectedStepId(nextStepId);
    const existing = notesDataRef.current[nextStepId];
    setDraft(typeof existing === 'string' ? existing : '');
    setDirty(false);
  };

  if (!isWorkflowNotes) {
    // NotesGallery is only expected to be used in workflow 'user' mode.
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="w-full h-screen max-w-full max-h-full md:max-w-[90vw] md:h-[90vh] md:rounded-lg p-0 overflow-hidden flex flex-col [&>button]:hidden">
        <DialogHeader className="px-2 md:px-4 py-1.5 md:py-2 border-b flex-shrink-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-lg md:text-xl font-bold flex items-center gap-2">
              <FileText className="w-5 h-5" />
              {title}
            </DialogTitle>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => void saveNow()}
                disabled={saving || !dirty}
                className="h-9 px-3 text-xs md:h-8"
              >
                Save
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleDialogOpenChange(false)}
                disabled={saving}
                className="h-9 px-3 text-xs md:h-8"
              >
                Close
              </Button>
            </div>
          </div>
          {saving ? (
            <DialogDescription className="text-xs text-muted-foreground mt-1 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving...
            </DialogDescription>
          ) : dirty ? (
            <DialogDescription className="text-xs text-muted-foreground mt-1">Not saved yet</DialogDescription>
          ) : notesData[selectedStepId] ? (
            <DialogDescription className="text-xs text-muted-foreground mt-1">Saved</DialogDescription>
          ) : null}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-2 md:px-4 py-3 md:py-4">
          {loadingSteps || loadingNotes ? (
            <div className="flex items-center justify-center py-12">
              <div className="text-muted-foreground flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading notes...
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="notes-step-select">Step</Label>
                <Select value={selectedStepId} onValueChange={handleStepChange}>
                  <SelectTrigger id="notes-step-select">
                    <SelectValue placeholder="Select a step" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={GENERAL_NOTES_STEP_ID}>General</SelectItem>
                    {availableSteps.map(step => (
                      <SelectItem key={step.id} value={step.id}>
                        {getStepDisplayName(step)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="notes-text">Note</Label>
                <Textarea
                  id="notes-text"
                  value={draft}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDraft(next);
                    if (!selectedStepId) {
                      setDirty(false);
                      return;
                    }
                    const baseline = notesDataRef.current[selectedStepId] ?? '';
                    setDirty(next !== baseline);
                  }}
                  placeholder="Write your note here..."
                  rows={14}
                  className="resize-none"
                  disabled={!selectedStepId}
                />
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

