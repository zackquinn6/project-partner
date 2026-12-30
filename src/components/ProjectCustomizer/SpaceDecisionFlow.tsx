import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { WorkflowDecisionEngine } from './WorkflowDecisionEngine';
import { ProjectRun } from '../../interfaces/ProjectRun';
import { CheckCircle2, Edit2 } from 'lucide-react';
import type { ScopeMeasurementsController } from '@/hooks/useScopeMeasurements';
import { readSpaceMeasurement, type ScopeMeasurement } from '@/utils/scopeMeasurements';
import { ScopeMeasurementInputs } from './ScopeMeasurementInputs';
import { Button } from '../ui/button';

interface ProjectSpace {
  id: string;
  space_name: string; // Changed from 'name' to 'space_name' for clarity and consistency with database
  spaceType: string;
  scaleValue?: number;
  scaleUnit?: string;
}

type SpaceDecisionMap = Record<string, {
  standardDecisions: Record<string, string[]>;
  ifNecessaryWork: Record<string, string[]>;
}>;

interface SpaceDecisionFlowProps {
  spaces: ProjectSpace[];
  projectRun: ProjectRun;
  spaceDecisions: SpaceDecisionMap;
  onSpaceDecision: (
    spaceId: string,
    phaseId: string,
    type: 'standard' | 'ifNecessary',
    decisions: string[]
  ) => void;
  onEditSpace?: (spaceId: string) => void;
  measurements: ScopeMeasurementsController;
  measurementsBySpace: Record<string, ScopeMeasurement[]>;
  projectUnit: string | null;
  onPrimarySaved?: (spaceId: string, unit: string, value: number | null) => void;
}

/** True when every required alternate decision for the space has been answered. */
export function areSpaceRequiredDecisionsComplete(
  projectRun: ProjectRun,
  spaceId: string,
  spaceDecisions: SpaceDecisionMap
): boolean {
  const spaceState = spaceDecisions[spaceId];
  if (!spaceState) return false;

  let requiredCount = 0;
  let madeCount = 0;

  projectRun.phases?.forEach((phase) => {
    const seenGroups = new Set<string>();
    phase.operations.forEach((operation) => {
      const flowType = (operation as any).flowType || 'prime';
      if (flowType === 'alternate') {
        const groupKey = (operation as any).alternateGroup || 'choice-group';
        if (!seenGroups.has(groupKey)) {
          seenGroups.add(groupKey);
          requiredCount++;
          const decisions = spaceState.standardDecisions[phase.id] || [];
          if (decisions.some((d) => d.startsWith(groupKey + ':'))) {
            madeCount++;
          }
        }
      }
    });
  });

  return requiredCount === 0 || madeCount === requiredCount;
}

export const SpaceDecisionFlow: React.FC<SpaceDecisionFlowProps> = ({
  spaces,
  projectRun,
  spaceDecisions,
  onSpaceDecision,
  onEditSpace,
  measurements,
  measurementsBySpace,
  projectUnit,
  onPrimarySaved
}) => {
  const handleStandardDecision = (spaceId: string) => (phaseId: string, alternatives: string[]) => {
    onSpaceDecision(spaceId, phaseId, 'standard', alternatives);
  };

  const handleIfNecessaryWork = (spaceId: string) => (phaseId: string, optionalWork: string[]) => {
    onSpaceDecision(spaceId, phaseId, 'ifNecessary', optionalWork);
  };

  const getSpaceDecisionState = (spaceId: string) => {
    return {
      standardDecisions: spaceDecisions[spaceId]?.standardDecisions || {},
      ifNecessaryWork: spaceDecisions[spaceId]?.ifNecessaryWork || {}
    };
  };

  const isSpaceComplete = (spaceId: string) => {
    const stored = measurements.spaces.find((s) => s.id === spaceId);
    return (
      areSpaceRequiredDecisionsComplete(projectRun, spaceId, spaceDecisions) &&
      (measurementsBySpace[spaceId].length === 0 ||
        (stored !== undefined &&
          measurementsBySpace[spaceId].every((m) => readSpaceMeasurement(stored, m.unit) !== null)))
    );
  };

  // Note: This component should always receive at least one space (default "Space 1")
  // The check below is kept as a safety fallback but should rarely be needed
  if (spaces.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <p className="text-muted-foreground">
            Please add spaces in the previous step to continue.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      {spaces.map((space) => (
        <Card key={space.id} className="border-2">
          <CardHeader className="p-3 md:p-6">
            <CardTitle className="flex items-center justify-between text-base font-semibold">
              <div className="flex items-center gap-2">
                <span>{space.space_name}</span>
                {onEditSpace && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                    onClick={() => onEditSpace(space.id)}
                    title={`Edit ${space.space_name}`}
                    aria-label={`Edit ${space.space_name}`}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
              {isSpaceComplete(space.id) && (
                <Badge variant="default" className="bg-success text-xs">
                  <CheckCircle2 className="w-3 h-3 mr-1" />
                  Complete
                </Badge>
              )}
            </CardTitle>
            {measurementsBySpace[space.id].length > 0 && (
              <div className="mt-2 border-t pt-3 text-left">
                <ScopeMeasurementInputs
                  spaceId={space.id}
                  spaceName={space.space_name}
                  measurements={measurementsBySpace[space.id]}
                  controller={measurements}
                  projectUnit={projectUnit}
                  location="scope"
                  onPrimarySaved={onPrimarySaved}
                />
              </div>
            )}
          </CardHeader>
          <CardContent className="p-3 pt-0 md:p-6 md:pt-0">
            <WorkflowDecisionEngine
              projectRun={projectRun}
              onStandardDecision={handleStandardDecision(space.id)}
              onIfNecessaryWork={handleIfNecessaryWork(space.id)}
              customizationState={getSpaceDecisionState(space.id)}
            />
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
