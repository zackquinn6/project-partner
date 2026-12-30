import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CheckCircle, Plus, GripVertical, Trash2, AlertTriangle, Layers, X } from 'lucide-react';
import { CustomWorkTable } from '@/components/CustomWorkTable';
import { TableViewSwitch } from '@/components/TableViewSwitch';
import { useProject } from '@/contexts/ProjectContext';
import { useTableView } from '@/hooks/useTableView';
import { Phase, Operation, WorkflowStep } from '@/interfaces/Project';
import { supabase } from '@/integrations/supabase/client';
import { addCustomWork, createCustomPhase } from '@/utils/customWork';
import { getBlockedPhaseIdsFromSchedulingPrerequisites } from '@/utils/decisionTreeSchedulingPrereqs';

interface UnplannedWorkWindowProps {
  isOpen: boolean;
  onClose: () => void;
}

interface DraggedPhase extends Phase {
  sourceProjectId: string;
  sourceProjectName: string;
}

export const UnplannedWorkWindow: React.FC<UnplannedWorkWindowProps> = ({
  isOpen,
  onClose
}) => {
  const {
    currentProjectRun,
    updateProjectRun,
    projects
  } = useProject();

  const [view, setView] = useTableView(isOpen);
  const [selectedPhases, setSelectedPhases] = useState<Phase[]>([]);
  const [isManualPhaseDialogOpen, setIsManualPhaseDialogOpen] = useState(false);
  const [manualPhaseForm, setManualPhaseForm] = useState({
    name: '',
    description: ''
  });
  const [draggedItem, setDraggedItem] = useState<DraggedPhase | null>(null);
  const [draggedPhaseIndex, setDraggedPhaseIndex] = useState<number | null>(null);
  const [dropZoneIndex, setDropZoneIndex] = useState<number | null>(null);

  const blockedPhasesFetchKey = useMemo(
    () =>
      projects
        .filter(
          (project) =>
            project.publishStatus === 'published' && project.id !== currentProjectRun?.projectId
        )
        .map((p) => p.id)
        .sort()
        .join('|'),
    [projects, currentProjectRun?.projectId]
  );

  const [blockedPhasesByProjectId, setBlockedPhasesByProjectId] = useState<
    Map<string, Set<string>>
  >(new Map());

  useEffect(() => {
    const ids = blockedPhasesFetchKey ? blockedPhasesFetchKey.split('|').filter(Boolean) : [];
    if (ids.length === 0) {
      setBlockedPhasesByProjectId(new Map());
      return;
    }
    let cancelled = false;
    void (async () => {
      const results = await Promise.all(
        ids.map((id) =>
          supabase.from('projects').select('scheduling_prerequisites').eq('id', id).maybeSingle()
        )
      );
      if (cancelled) return;
      const next = new Map<string, Set<string>>();
      results.forEach((res, i) => {
        const pid = ids[i];
        if (res.error || res.data === null) return;
        next.set(
          pid,
          getBlockedPhaseIdsFromSchedulingPrerequisites(res.data.scheduling_prerequisites)
        );
      });
      setBlockedPhasesByProjectId(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [blockedPhasesFetchKey]);

  const availablePhases: DraggedPhase[] = useMemo(
    () =>
      projects
        .filter(
          (project) =>
            project.publishStatus === 'published' && project.id !== currentProjectRun?.projectId
        )
        .flatMap((project) =>
          project.phases
            .filter((phase) => phase.name !== 'Kickoff')
            .filter((phase) => !blockedPhasesByProjectId.get(project.id)?.has(phase.id))
            .map((phase) => ({
              ...phase,
              sourceProjectId: project.id,
              sourceProjectName: project.name,
            }))
        ),
    [projects, currentProjectRun?.projectId, blockedPhasesByProjectId]
  );

  const handleDragStart = (e: React.DragEvent, phase: DraggedPhase) => {
    setDraggedItem(phase);
    setDraggedPhaseIndex(null);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleSelectedPhaseDragStart = (e: React.DragEvent, index: number) => {
    setDraggedPhaseIndex(index);
    setDraggedItem(null);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, targetIndex?: number) => {
    e.preventDefault();
    if (draggedPhaseIndex !== null) {
      e.dataTransfer.dropEffect = 'move';
      setDropZoneIndex(targetIndex ?? null);
    } else {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: React.DragEvent, targetIndex?: number) => {
    e.preventDefault();
    
    if (draggedPhaseIndex !== null) {
      // Reordering existing new phase within the selectedPhases
      const newPhases = [...selectedPhases];
      const [draggedPhase] = newPhases.splice(draggedPhaseIndex, 1);
      
      const insertIndex = targetIndex !== undefined ? Math.min(targetIndex, newPhases.length) : newPhases.length;
      newPhases.splice(insertIndex, 0, draggedPhase);
      
      setSelectedPhases(newPhases);
    } else if (draggedItem) {
      // Adding new phase from library - insert into the project at the specified position
      const newPhase: Phase = {
        id: `${draggedItem.id}-${Date.now()}`,
        name: draggedItem.name,
        description: `${draggedItem.description} (from ${draggedItem.sourceProjectName})`,
        operations: draggedItem.operations
      };
      
      if (targetIndex !== undefined && currentProjectRun) {
        // Calculate valid insertion positions (after standard phases, before Close Project)
        const standardPhaseNames = ['Kickoff', 'Planning', 'Ordering'];
        const standardPhaseCount = standardPhaseNames.filter(name => 
          currentProjectRun.phases.some((p: any) => p.name === name)
        ).length;
        
        const closeProjectIndex = currentProjectRun.phases.findIndex((p: any) => p.name === 'Close Project');
        const validInsertIndex = Math.max(standardPhaseCount, Math.min(targetIndex, closeProjectIndex >= 0 ? closeProjectIndex : currentProjectRun.phases.length));
        
        // Insert directly into project run phases
        const updatedPhases = [...currentProjectRun.phases];
        updatedPhases.splice(validInsertIndex, 0, newPhase);
        
        // Update the project run immediately
        updateProjectRun({
          ...currentProjectRun,
          phases: updatedPhases,
          updatedAt: new Date()
        });
      } else {
        // Add to selectedPhases list (these will be inserted at the end when confirmed)
        setSelectedPhases(prev => [...prev, newPhase]);
      }
    }
    
    setDraggedItem(null);
    setDraggedPhaseIndex(null);
    setDropZoneIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedItem(null);
    setDraggedPhaseIndex(null);
    setDropZoneIndex(null);
  };

  const handleRemovePhase = (phaseId: string) => {
    setSelectedPhases(prev => prev.filter(phase => phase.id !== phaseId));
  };

  const handleAddManualPhase = () => {
    const name = manualPhaseForm.name.trim();
    if (!name) return;

    // The workflow only shows steps, so the phase starts with one the user can complete.
    const [newPhase] = addCustomWork(
      [createCustomPhase(name, manualPhaseForm.description)],
      [{ phase: name, operation: name, step: name, hours: null }]
    );
    setSelectedPhases(prev => [...prev, newPhase]);
    setManualPhaseForm({ name: '', description: '' });
    setIsManualPhaseDialogOpen(false);
  };

  const handleAddUnplannedWork = async () => {
    if (!currentProjectRun || selectedPhases.length === 0) return;

    // Calculate insert position (before Close Project if it exists)
    const closeProjectIndex = currentProjectRun.phases.findIndex((p: any) => p.name === 'Close Project');
    const insertIndex = closeProjectIndex >= 0 ? closeProjectIndex : currentProjectRun.phases.length;

    // Insert the selected phases at the calculated position
    const updatedPhases = [...currentProjectRun.phases];
    updatedPhases.splice(insertIndex, 0, ...selectedPhases);
    
    await updateProjectRun({
      ...currentProjectRun,
      phases: updatedPhases,
      updatedAt: new Date()
    });
    
    // Reset state and close
    setSelectedPhases([]);
    onClose();
  };

  const hasManualPhases = selectedPhases.some(phase => phase.isCustom === true);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="!w-[90vw] !h-[90vh] !max-w-[90vw] !max-h-[90vh] p-0 [&>button]:hidden overflow-hidden flex flex-col !fixed !left-[50%] !top-[50%] !translate-x-[-50%] !translate-y-[-50%]">
        <DialogHeader className="px-6 pt-6 pb-4 border-b flex-shrink-0">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-xl font-bold">Add Unplanned Work</DialogTitle>
            {currentProjectRun ? <TableViewSwitch view={view} onViewChange={setView} /> : null}
          </div>
          <DialogDescription className="text-base">
            Add additional phases to handle unexpected work discovered during your project
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col flex-1 min-h-0 px-6 pb-6">
          {view === 'table' && currentProjectRun ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pt-4">
              <Alert className="border-warning-soft/40 bg-warning-soft/10">
                <AlertTriangle className="w-4 h-4" />
                <AlertDescription>
                  Adding custom work ends success guarantee coverage for this run.
                </AlertDescription>
              </Alert>
              <CustomWorkTable projectRun={currentProjectRun} />
              <div className="flex justify-end">
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 flex-1 min-h-0 overflow-hidden">
            {/* Available Phases Library */}
            <Card className="flex flex-col min-h-0">
              <CardHeader className="flex-shrink-0 pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Layers className="w-4 h-4" />
                  Phase Library
                </CardTitle>
                <CardDescription className="text-sm">
                  Drag phases from other projects to handle unplanned work
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                  {availablePhases.map(phase => (
                    <Card 
                      key={`${phase.sourceProjectId}-${phase.id}`} 
                      className="cursor-grab active:cursor-grabbing hover:shadow-md transition-shadow flex-shrink-0" 
                      draggable 
                      onDragStart={e => handleDragStart(e, phase)}
                    >
                      <CardContent className="p-3">
                        <div className="flex items-start gap-2">
                          <GripVertical className="w-3 h-3 text-muted-foreground mt-1 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <h4 className="font-medium text-sm truncate">{phase.name}</h4>
                            {phase.description ? (
                              <p className="text-xs text-muted-foreground mb-2 line-clamp-2">
                                {phase.description}
                              </p>
                            ) : null}
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge variant="outline" className="text-xs">
                                from {phase.sourceProjectName}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {phase.operations.length} operation(s)
                              </span>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                  
                  {availablePhases.length === 0 && (
                    <div className="text-center py-6 text-muted-foreground">
                      <Layers className="w-6 h-6 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">No additional phases available</p>
                    </div>
                  )}
                </div>

                <div className="mt-3 pt-3 border-t flex-shrink-0">
                  <Dialog open={isManualPhaseDialogOpen} onOpenChange={setIsManualPhaseDialogOpen}>
                    <Button variant="outline" size="sm" className="w-full" onClick={() => setIsManualPhaseDialogOpen(true)}>
                      <Plus className="w-3 h-3 mr-2" />
                      Add Custom Phase
                    </Button>
                    <DialogContent className="max-w-md">
                      <DialogHeader>
                        <DialogTitle>Add Custom Phase</DialogTitle>
                        <DialogDescription>
                          Create a custom phase for your specific unplanned work
                        </DialogDescription>
                      </DialogHeader>
                      
                      <Alert className="border-warning-soft/40 bg-warning-soft/10">
                        <AlertTriangle className="w-4 h-4" />
                        <AlertDescription>
                          <strong>Warning:</strong> Adding a custom phase ends success guarantee
                          coverage for this run. Pre-built phases from the library keep coverage.
                        </AlertDescription>
                      </Alert>

                      <div className="space-y-4">
                        <div>
                          <Label htmlFor="phase-name">Phase Name</Label>
                          <Input 
                            id="phase-name" 
                            value={manualPhaseForm.name} 
                            onChange={e => setManualPhaseForm(prev => ({
                              ...prev,
                              name: e.target.value
                            }))} 
                            placeholder="Enter phase name" 
                          />
                        </div>
                        <div>
                          <Label htmlFor="phase-description">Description</Label>
                          <Textarea 
                            id="phase-description" 
                            value={manualPhaseForm.description} 
                            onChange={e => setManualPhaseForm(prev => ({
                              ...prev,
                              description: e.target.value
                            }))} 
                            placeholder="Describe what this phase involves" 
                          />
                        </div>
                        <div className="flex gap-2 justify-end">
                          <Button variant="outline" onClick={() => setIsManualPhaseDialogOpen(false)}>
                            Cancel
                          </Button>
                          <Button onClick={handleAddManualPhase} disabled={!manualPhaseForm.name.trim()}>
                            Add Phase
                          </Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              </CardContent>
            </Card>

            {/* Project Plan */}
            <Card className="flex flex-col min-h-0">
              <CardHeader className="flex-shrink-0 pb-3">
                <CardTitle className="text-base">Project Plan</CardTitle>
                <CardDescription className="text-sm">
                  Current project phases - drop new phases to add them to your workflow
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div 
                  className="flex-1 min-h-0 overflow-y-auto space-y-1 p-3 border-2 border-dashed border-muted-foreground/20 rounded-lg transition-colors" 
                  onDragOver={handleDragOver} 
                  onDrop={handleDrop} 
                  onDragEnd={handleDragEnd}
                >
                  {/* Show current project phases with drop zones */}
                  {currentProjectRun && currentProjectRun.phases.map((phase: any, index: number) => {
                    // Use isStandard flag instead of hardcoded names
                    const isStandardPhase = phase.isStandard === true && !phase.isLinked;
                    const canDropBefore = !(phase.isStandard === true && !phase.isLinked && phase.phaseOrderNumber !== 'last');
                    const canDropAfter = !(phase.isStandard === true && !phase.isLinked && phase.phaseOrderNumber === 'last');
                    
                    return (
                      <div key={`phase-${phase.id}-${phase.name}-${index}`}>
                        {/* Drop Zone before each phase (only if allowed) */}
                        {canDropBefore && (
                          <div 
                            className={`h-2 ${dropZoneIndex === index ? 'bg-info/25 border-2 border-dashed border-info/40' : 'border border-dashed border-muted-foreground/20'} rounded transition-all duration-200`}
                            onDragOver={e => handleDragOver(e, index)}
                            onDrop={e => handleDrop(e, index)}
                          >
                            {dropZoneIndex === index && (
                              <div className="text-xs text-info text-center py-1">Drop new phase here</div>
                            )}
                          </div>
                        )}

                        {/* Existing Phase */}
                        <Card className={`border flex-shrink-0 ${isStandardPhase ? 'border-info/40 bg-info/10' : 'border-muted bg-muted/50'}`}>
                          <CardContent className="p-2">
                            <div className="flex items-center gap-2">
                              <Badge variant={isStandardPhase ? "default" : "secondary"} className="text-xs">
                                {index + 1}
                              </Badge>
                              <span className="font-medium text-sm truncate flex-1">{phase.name}</span>
                              {isStandardPhase && (
                                <Badge variant="outline" className="text-xs border-info/40 text-info">
                                  Standard
                                </Badge>
                              )}
                              <div className="text-xs text-muted-foreground">
                                {phase.operations?.length || 0} ops
                              </div>
                            </div>
                            {phase.description && (
                              <p className="text-xs text-muted-foreground mt-1 truncate">
                                {phase.description}
                              </p>
                            )}
                          </CardContent>
                        </Card>

                        {/* Drop Zone after each phase (only if allowed) */}
                        {canDropAfter && (
                          <div 
                            className={`h-2 ${dropZoneIndex === index + 1 ? 'bg-info/25 border-2 border-dashed border-info/40' : 'border border-dashed border-muted-foreground/20'} rounded transition-all duration-200`}
                            onDragOver={e => handleDragOver(e, index + 1)}
                            onDrop={e => handleDrop(e, index + 1)}
                          >
                            {dropZoneIndex === index + 1 && (
                              <div className="text-xs text-info text-center py-1">Drop new phase here</div>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}

                  {/* Final drop zone at the end (before Close Project if it exists) */}
                  {currentProjectRun && (
                    <div 
                      className={`h-3 ${dropZoneIndex === (currentProjectRun?.phases?.length || 0) ? 'bg-info/25 border-2 border-dashed border-info/40' : 'border border-dashed border-muted-foreground/30'} rounded transition-all duration-200`}
                      onDragOver={e => {
                        const closeProjectIndex = currentProjectRun.phases.findIndex((p: any) => p.name === 'Close Project');
                        const targetIndex = closeProjectIndex >= 0 ? closeProjectIndex : currentProjectRun.phases.length;
                        handleDragOver(e, targetIndex);
                      }}
                      onDrop={e => {
                        const closeProjectIndex = currentProjectRun.phases.findIndex((p: any) => p.name === 'Close Project');
                        const targetIndex = closeProjectIndex >= 0 ? closeProjectIndex : currentProjectRun.phases.length;
                        handleDrop(e, targetIndex);
                      }}
                    >
                      {(() => {
                        const closeProjectIndex = currentProjectRun.phases.findIndex((p: any) => p.name === 'Close Project');
                        const targetIndex = closeProjectIndex >= 0 ? closeProjectIndex : currentProjectRun.phases.length;
                        return dropZoneIndex === targetIndex ? (
                          <div className="text-xs text-info text-center py-2">Drop new phase here</div>
                        ) : (
                          <div className="text-xs text-muted-foreground text-center py-2">
                            {closeProjectIndex >= 0 ? 'Add phases before Close Project' : 'Add phases to the end'}
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Show selected/new phases that will be added */}
                  {selectedPhases.length > 0 && (
                    <div className="mt-3 pt-3 border-t">
                      <h4 className="font-medium text-sm mb-2 text-success">New Phases to Add:</h4>
                      {selectedPhases.map((phase, index) => (
                        <Card key={phase.id} className="mb-2 border-success/40 bg-success/10 flex-shrink-0">
                          <CardContent className="p-2">
                            <div className="flex items-start justify-between">
                              <div className="flex items-start gap-2 flex-1 min-w-0">
                                <GripVertical className="w-3 h-3 text-muted-foreground mt-1 flex-shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <h4 className="font-medium text-sm truncate">
                                    {phase.name}
                                    {phase.isCustom === true && (
                                      <Badge variant="outline" className="ml-2 text-xs border-warning-soft/40 text-warning-soft">
                                        Custom
                                      </Badge>
                                    )}
                                  </h4>
                                  {phase.description ? (
                                    <p className="text-xs text-muted-foreground mt-1 truncate">
                                      {phase.description}
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                onClick={() => handleRemovePhase(phase.id)} 
                                className="text-destructive hover:text-destructive flex-shrink-0 p-1"
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  )}

                  {!currentProjectRun?.phases?.length && selectedPhases.length === 0 && (
                    <div className="text-center py-6 text-muted-foreground">
                      <Layers className="w-6 h-6 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">Drop phases here to add to your project</p>
                    </div>
                  )}
                </div>

                {hasManualPhases && (
                  <Alert className="mt-3 border-warning-soft/40 bg-warning-soft/10 flex-shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                    <AlertDescription>
                      Adding these custom phases ends success guarantee coverage for this run.
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex gap-2 mt-3 flex-shrink-0">
                  <Button variant="outline" onClick={onClose} className="flex-1">
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleAddUnplannedWork} 
                    disabled={selectedPhases.length === 0}
                    className="flex-1 bg-success hover:bg-success"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Add Unplanned Work
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};