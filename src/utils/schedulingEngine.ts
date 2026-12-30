import { 
  SchedulingInputs, 
  SchedulingResult, 
  Task, 
  Worker, 
  ScheduledTask, 
  RemediationSuggestion,
  RemediationPayload,
  TimeSlot,
  SchedulingHeuristics,
} from '@/interfaces/Scheduling';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;

function endOfLocalDay(date: Date): Date {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function plannedFinishOf(scheduledTasks: ScheduledTask[]): Date | null {
  const confirmed = scheduledTasks.filter((st) => st.status === 'confirmed');
  if (confirmed.length === 0) return null;
  return confirmed.reduce(
    (latest, task) => (task.endTime > latest ? task.endTime : latest),
    confirmed[0].endTime
  );
}

function meetsGoal(
  finish: Date | null,
  goal: Date,
  riskContingencyDays: number,
  hasConflicts: boolean
): boolean {
  if (hasConflicts || finish == null) return false;
  const adjusted = new Date(finish.getTime() + riskContingencyDays * MS_PER_DAY);
  return adjusted <= endOfLocalDay(goal);
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function toDateInputValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseHourMinute(value: string | undefined): { h: number; m: number } {
  if (!value) return { h: 9, m: 0 };
  const [h, m] = value.split(':').map(Number);
  return { h: Number.isFinite(h) ? h : 9, m: Number.isFinite(m) ? m : 0 };
}

function addHoursToTime(time: string, extraHours: number): string {
  const { h, m } = parseHourMinute(time);
  const totalMinutes = h * 60 + m + Math.round(extraHours * 60);
  const clamped = Math.min(23 * 60 + 59, Math.max(0, totalMinutes));
  const nh = Math.floor(clamped / 60);
  const nm = clamped % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export class SchedulingEngine {
  private heuristics: SchedulingHeuristics = {
    bufferMapping: {
      '0.9-1.0': 0,
      '0.75-0.9': 0.1,
      '0.6-0.75': 0.2,
      '0.0-0.6': 0.35
    },
    nightWorkPenalty: 0.15,
    helperEfficiency: {
      single: 0.4,
      diminishingReturns: 0.2
    },
    phaseBuffer: {
      lowConfidenceThreshold: 0.75,
      bufferBlocks: 1
    }
  };

  computeSchedule(inputs: SchedulingInputs): SchedulingResult {
    try {
      const core = this.computeScheduleCore(inputs);
      const remediations = this.generateRemediations(core, inputs);
      return {
        ...core,
        remediations,
      };
    } catch (error) {
      console.error('Scheduling error:', error);
      return {
        scheduledTasks: [],
        criticalPath: [],
        totalDuration: 0,
        remediations: [],
        warnings: ['Failed to generate schedule. Please check inputs and try again.'],
        slackTimes: {}
      };
    }
  }

  /** Core schedule without remediation simulation (avoids recursion). */
  private computeScheduleCore(inputs: SchedulingInputs): SchedulingResult {
    const availableSlots = this.withoutPinnedWork(this.expandAvailability(inputs), inputs.tasks);
    const sortedTasks = this.validateAndSortTasks(inputs.tasks);
    const bufferedTasks = this.applyBuffers(sortedTasks, inputs.scheduleTempo);
    const scheduledTasks = this.forwardPlacement(bufferedTasks, availableSlots, inputs);
    const { criticalPath, slackTimes } = this.calculateCriticalPath(
      scheduledTasks,
      bufferedTasks
    );
    const warnings = this.detectWarnings(scheduledTasks, inputs);
    const totalDuration = this.calculateTotalDuration(scheduledTasks);

    return {
      scheduledTasks,
      criticalPath,
      totalDuration,
      remediations: [],
      warnings,
      slackTimes,
    };
  }

  private expandAvailability(inputs: SchedulingInputs): TimeSlot[] {
    const slots: TimeSlot[] = [];
    const blackoutKeys = new Set(
      inputs.blackoutDates.map((d) => d.toDateString())
    );
    const hardHorizon = endOfLocalDay(
      inputs.dropDeadDate || inputs.targetCompletionDate
    );

    inputs.workers.forEach((worker) => {
      worker.availability.forEach((slot) => {
        if (!slot.isAvailable) return;
        const durationMs = slot.end.getTime() - slot.start.getTime();
        const isConcreteDayWindow = durationMs > 0 && durationMs <= 24 * 60 * 60 * 1000;

        if (isConcreteDayWindow) {
          if (blackoutKeys.has(slot.start.toDateString())) return;
          if (slot.start > hardHorizon) return;
          slots.push({
            start: new Date(slot.start),
            end: new Date(slot.end),
            workerId: worker.id,
            isAvailable: true,
          });
          return;
        }

        // Legacy: wide open range - expand day-by-day through hard horizon
        const searchLimit = new Date(hardHorizon);
        searchLimit.setDate(searchLimit.getDate() - 90);
        let currentDate = new Date(Math.max(searchLimit.getTime(), slot.start.getTime()));

        while (currentDate <= hardHorizon) {
          const isBlackout = blackoutKeys.has(currentDate.toDateString());
          if (!isBlackout && this.isWorkingDay(currentDate, {
            ...inputs.siteConstraints,
            weekendsOnly: worker.weekendsOnly ?? inputs.siteConstraints.weekendsOnly,
          })) {
            const dayStart = new Date(currentDate);
            const hours = worker.workingHours ?? {
              start: inputs.siteConstraints.allowedWorkHours.weekdays.start,
              end: inputs.siteConstraints.allowedWorkHours.weekdays.end,
            };
            const [sh, sm] = hours.start.split(':').map(Number);
            const [eh, em] = hours.end.split(':').map(Number);
            dayStart.setHours(sh || 9, sm || 0, 0, 0);
            const dayEnd = new Date(currentDate);
            dayEnd.setHours(eh || 17, em || 0, 0, 0);
            slots.push({
              start: dayStart,
              end: dayEnd,
              workerId: worker.id,
              isAvailable: true,
            });
          }
          currentDate.setDate(currentDate.getDate() + 1);
        }
      });
    });

    // Earliest-first for ASAP placement
    return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  /** Time taken by pinned work is not offered to other tasks. */
  private withoutPinnedWork(slots: TimeSlot[], tasks: Task[]): TimeSlot[] {
    const taken = tasks.flatMap((task) =>
      task.pinned
        ? task.pinned.workBlocks.map((block) => ({ ...block, workerId: task.pinned!.workerId }))
        : []
    );
    return taken.reduce(
      (open, block) =>
        open.flatMap((slot) => {
          if (slot.workerId !== block.workerId || block.end <= slot.start || block.start >= slot.end) {
            return [slot];
          }
          return [
            { ...slot, end: block.start },
            { ...slot, start: block.end },
          ].filter((part) => part.end > part.start);
        }),
      slots
    );
  }

  private validateAndSortTasks(tasks: Task[]): Task[] {
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const sorted: Task[] = [];

    const visit = (taskId: string): boolean => {
      if (visiting.has(taskId)) {
        throw new Error(`Circular dependency detected involving task: ${taskId}`);
      }
      if (visited.has(taskId)) return true;

      visiting.add(taskId);
      
      const task = tasks.find(t => t.id === taskId);
      if (!task) return false;

      for (const depId of task.dependencies) {
        if (!visit(depId)) {
          throw new Error(`Missing dependency: ${depId} for task: ${taskId}`);
        }
      }

      visiting.delete(taskId);
      visited.add(taskId);
      sorted.push(task);
      
      return true;
    };

    for (const task of tasks) {
      visit(task.id);
    }

    // Dependency order (prerequisites first) for forward placement
    return sorted;
  }

  private applyBuffers(tasks: Task[], scheduleTempo: string): Task[] {
    const tempoMultiplier = {
      extended: 1.5,
      steady: 1.0,
      fast_track: 0.7
    }[scheduleTempo] || 1.0;

    return tasks.map(task => {
      if (task.isCalendarWait) {
        return task;
      }

      if (
        task.percentileContingencyHours != null &&
        Number.isFinite(task.percentileContingencyHours) &&
        task.percentileContingencyHours >= 0
      ) {
        const contingency = task.percentileContingencyHours * tempoMultiplier;
        return {
          ...task,
          estimatedHours: task.estimatedHours + contingency,
        };
      }

      const confidence = task.confidence ?? 0.7;
      let bufferPercent = 0;

      for (const [range, buffer] of Object.entries(this.heuristics.bufferMapping)) {
        const [min, max] = range.split('-').map(parseFloat);
        if (confidence >= min && confidence <= max) {
          bufferPercent = buffer;
          break;
        }
      }

      const adjustedBuffer = bufferPercent * tempoMultiplier;
      const bufferedHours = task.estimatedHours * (1 + adjustedBuffer);

      return {
        ...task,
        estimatedHours: bufferedHours
      };
    });
  }

  /**
   * Earliest-fit placement: schedule each task in the earliest suitable availability
   * slot after dependency + material lead constraints. Horizon is drop-dead (or goal).
   */
  private forwardPlacement(
    tasks: Task[],
    availableSlots: TimeSlot[],
    inputs: SchedulingInputs
  ): ScheduledTask[] {
    const scheduledTasks: ScheduledTask[] = [];
    const reservedUntil = new Map<string, number>();
    const taskEndTimes = new Map<string, Date>();
    const conflictedTaskIds = new Set<string>();
    const hardHorizon = endOfLocalDay(
      inputs.dropDeadDate || inputs.targetCompletionDate
    );
    const goal = endOfLocalDay(inputs.targetCompletionDate);
    const now = new Date();

    for (const task of tasks) {
      if (task.pinned) {
        scheduledTasks.push({
          taskId: task.id,
          workerId: task.pinned.workerId,
          startTime: task.pinned.start,
          endTime: task.pinned.end,
          targetCompletionDate: task.pinned.end,
          latestCompletionDate: goal,
          status: 'confirmed',
          bufferApplied: 0,
          isManualEdit: true,
          workBlocks: task.pinned.workBlocks,
          isWait: task.isCalendarWait === true
        });
        taskEndTimes.set(task.id, task.pinned.end);
        continue;
      }

      const workerType = this.getRequiredWorkerType(task, inputs);
      const taskDurationMs = task.estimatedHours * MS_PER_HOUR;

      let earliestStart = new Date(now);
      let blockedByConflict = false;
      for (const depId of task.dependencies) {
        if (conflictedTaskIds.has(depId)) {
          blockedByConflict = true;
          break;
        }
        const depEnd = taskEndTimes.get(depId);
        if (!depEnd) continue;
        const leadDaysRaw = task.materialLeadTimeDays;
        let leadDays = 0;
        if (typeof leadDaysRaw === 'number' && !Number.isNaN(leadDaysRaw)) {
          leadDays = leadDaysRaw;
        }
        const candidate = new Date(depEnd.getTime() + leadDays * MS_PER_DAY);
        if (candidate > earliestStart) earliestStart = candidate;
      }

      if (blockedByConflict) {
        scheduledTasks.push({
          taskId: task.id,
          workerId: inputs.workers[0]?.id || 'unknown',
          startTime: new Date(),
          endTime: new Date(),
          targetCompletionDate: new Date(),
          latestCompletionDate: hardHorizon,
          status: 'conflict',
          bufferApplied: 0,
          workBlocks: [],
          isWait: task.isCalendarWait === true
        });
        conflictedTaskIds.add(task.id);
        continue;
      }

      if (!task.isCalendarWait && task.estimatedHours === 0) {
        const workerId = inputs.workers[0]?.id;
        if (!workerId) {
          scheduledTasks.push({
            taskId: task.id,
            workerId: 'unknown',
            startTime: new Date(),
            endTime: new Date(),
            targetCompletionDate: new Date(),
            latestCompletionDate: hardHorizon,
            status: 'conflict',
            bufferApplied: 0,
            workBlocks: [],
            isWait: task.isCalendarWait === true
          });
          conflictedTaskIds.add(task.id);
          continue;
        }
        scheduledTasks.push({
          taskId: task.id,
          workerId,
          startTime: earliestStart,
          endTime: earliestStart,
          targetCompletionDate: earliestStart,
          latestCompletionDate: goal,
          status: 'confirmed',
          bufferApplied: 0,
          workBlocks: [],
          isWait: false
        });
        taskEndTimes.set(task.id, earliestStart);
        continue;
      }

      if (task.isCalendarWait) {
        const waitEnd = new Date(earliestStart.getTime() + taskDurationMs);
        const workerId = inputs.workers[0]?.id;
        if (!workerId || !(task.estimatedHours > 0) || waitEnd > hardHorizon) {
          scheduledTasks.push({
            taskId: task.id,
            workerId: workerId || 'unknown',
            startTime: new Date(),
            endTime: new Date(),
            targetCompletionDate: new Date(),
            latestCompletionDate: hardHorizon,
            status: 'conflict',
            bufferApplied: 0,
            workBlocks: [],
            isWait: task.isCalendarWait === true
          });
          conflictedTaskIds.add(task.id);
          continue;
        }

        scheduledTasks.push({
          taskId: task.id,
          workerId,
          startTime: earliestStart,
          endTime: waitEnd,
          targetCompletionDate: waitEnd,
          latestCompletionDate: goal,
          status: 'confirmed',
          bufferApplied: 0,
          workBlocks: [],
          isWait: true
        });
        taskEndTimes.set(task.id, waitEnd);
        continue;
      }

      const suitableSlots = this.findEarliestSuitableSlots(
        task,
        availableSlots,
        workerType,
        earliestStart,
        hardHorizon,
        reservedUntil,
        inputs
      );

      if (suitableSlots.length > 0) {
        const selectedSlot = suitableSlots[0];
        const placement = this.placeAcrossSlots(
          selectedSlot,
          earliestStart,
          taskDurationMs,
          availableSlots,
          reservedUntil,
          hardHorizon
        );
        if (!placement) {
          scheduledTasks.push({
            taskId: task.id,
            workerId: inputs.workers[0]?.id || 'unknown',
            startTime: new Date(),
            endTime: new Date(),
            targetCompletionDate: new Date(),
            latestCompletionDate: hardHorizon,
            status: 'conflict',
            bufferApplied: 0,
            workBlocks: [],
            isWait: task.isCalendarWait === true
          });
          conflictedTaskIds.add(task.id);
          continue;
        }

        const scheduledTask: ScheduledTask = {
          taskId: task.id,
          workerId: selectedSlot.workerId,
          startTime: placement.startTime,
          endTime: placement.endTime,
          targetCompletionDate: placement.endTime,
          latestCompletionDate: goal,
          status: 'confirmed',
          bufferApplied: this.calculateAppliedBuffer(task),
          workBlocks: placement.workBlocks,
          isWait: false
        };

        scheduledTasks.push(scheduledTask);
        taskEndTimes.set(task.id, placement.endTime);
        for (const reservation of placement.reservations) {
          reservedUntil.set(reservation.key, reservation.until);
        }
      } else {
        scheduledTasks.push({
          taskId: task.id,
          workerId: inputs.workers[0]?.id || 'unknown',
          startTime: new Date(),
          endTime: new Date(),
          targetCompletionDate: new Date(),
          latestCompletionDate: hardHorizon,
          status: 'conflict',
          bufferApplied: 0,
          workBlocks: [],
          isWait: task.isCalendarWait === true
        });
        conflictedTaskIds.add(task.id);
      }
    }

    return scheduledTasks;
  }

  private placeAcrossSlots(
    startSlot: TimeSlot,
    earliestStart: Date,
    taskDurationMs: number,
    availableSlots: TimeSlot[],
    reservedUntil: Map<string, number>,
    hardHorizon: Date
  ): {
    startTime: Date;
    endTime: Date;
    reservations: Array<{ key: string; until: number }>;
    workBlocks: ScheduledTask['workBlocks'];
  } | null {
    let remaining = taskDurationMs;
    const reservations: Array<{ key: string; until: number }> = [];
    const workBlocks: ScheduledTask['workBlocks'] = [];
    let startTime: Date | null = null;
    let endTime: Date | null = null;
    const placementStart = Math.max(startSlot.start.getTime(), earliestStart.getTime());

    const workerSlots = availableSlots
      .filter(
        (s) =>
          s.workerId === startSlot.workerId &&
          s.end.getTime() > placementStart &&
          s.start <= hardHorizon
      )
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    for (const slot of workerSlots) {
      if (remaining <= 0) break;
      const slotKey = `${slot.workerId}-${slot.start.getTime()}`;
      const freeFrom = reservedUntil.get(slotKey) ?? slot.start.getTime();

      // Work sessions may be non-contiguous across days; consume next free time in order.
      const usableStart = Math.max(slot.start.getTime(), freeFrom, placementStart);
      const usableEnd = Math.min(slot.end.getTime(), hardHorizon.getTime());
      if (usableEnd <= usableStart) continue;

      const take = Math.min(remaining, usableEnd - usableStart);
      if (!startTime) startTime = new Date(usableStart);
      endTime = new Date(usableStart + take);
      workBlocks.push({ start: new Date(usableStart), end: endTime });
      reservations.push({ key: slotKey, until: usableStart + take });
      remaining -= take;
    }

    if (remaining > 0 || !startTime || !endTime) return null;
    return { startTime, endTime, reservations, workBlocks };
  }

  private findEarliestSuitableSlots(
    task: Task,
    slots: TimeSlot[],
    workerType: 'owner' | 'helper',
    earliestStart: Date,
    hardHorizon: Date,
    reservedUntil: Map<string, number>,
    inputs: SchedulingInputs
  ): TimeSlot[] {
    const suitableSlots: TimeSlot[] = [];
    const taskDurationMs = task.estimatedHours * MS_PER_HOUR;
    const minContiguousMs = task.minContiguousHours * MS_PER_HOUR;

    for (const slot of slots) {
      if (slot.end <= earliestStart) continue;
      if (slot.start > hardHorizon) continue;

      const slotKey = `${slot.workerId}-${slot.start.getTime()}`;
      const freeFrom = reservedUntil.get(slotKey) ?? slot.start.getTime();
      const usableStartMs = Math.max(slot.start.getTime(), freeFrom, earliestStart.getTime());
      const usableEndMs = Math.min(slot.end.getTime(), hardHorizon.getTime());
      if (usableEndMs <= usableStartMs) continue;

      const worker = inputs.workers.find(w => w.id === slot.workerId);
      if (!worker || worker.type !== workerType) continue;

      const slotDurationMs = usableEndMs - usableStartMs;
      const canFitInSlot =
        slotDurationMs >= taskDurationMs && slotDurationMs >= Math.min(minContiguousMs, taskDurationMs);
      const canSpanForward =
        slotDurationMs >= Math.min(minContiguousMs, taskDurationMs) &&
        this.canCoverDurationFromSlot(
          slot,
          earliestStart,
          taskDurationMs,
          slots,
          reservedUntil,
          hardHorizon
        );

      if ((canFitInSlot || canSpanForward) &&
          this.respectsSiteConstraints(task, slot, inputs.siteConstraints)) {
        suitableSlots.push(slot);
      }
    }

    return suitableSlots.sort((a, b) => a.start.getTime() - b.start.getTime());
  }

  private canCoverDurationFromSlot(
    startSlot: TimeSlot,
    earliestStart: Date,
    taskDurationMs: number,
    slots: TimeSlot[],
    reservedUntil: Map<string, number>,
    hardHorizon: Date
  ): boolean {
    let remaining = taskDurationMs;
    const placementStart = Math.max(startSlot.start.getTime(), earliestStart.getTime());
    const workerSlots = slots
      .filter(
        (s) =>
          s.workerId === startSlot.workerId &&
          s.end.getTime() > placementStart &&
          s.start <= hardHorizon
      )
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    for (const slot of workerSlots) {
      const slotKey = `${slot.workerId}-${slot.start.getTime()}`;
      const freeFrom = reservedUntil.get(slotKey) ?? slot.start.getTime();
      const usableStart = Math.max(slot.start.getTime(), freeFrom, placementStart);
      const usableEnd = Math.min(slot.end.getTime(), hardHorizon.getTime());
      if (usableEnd <= usableStart) continue;
      remaining -= usableEnd - usableStart;
      if (remaining <= 0) return true;
    }
    return remaining <= 0;
  }

  private calculateCriticalPath(
    scheduledTasks: ScheduledTask[], 
    tasks: Task[]
  ): { criticalPath: string[], slackTimes: Record<string, number> } {
    const scheduledMap = new Map(scheduledTasks.map(st => [st.taskId, st]));
    
    const earliestStart = new Map<string, number>();
    const earliestFinish = new Map<string, number>();
    
    for (const task of tasks) {
      const scheduled = scheduledMap.get(task.id);
      if (!scheduled || scheduled.status !== 'confirmed') continue;
      
      const leadDaysRaw = task.materialLeadTimeDays;
      let leadDays = 0;
      if (typeof leadDaysRaw === 'number' && !Number.isNaN(leadDaysRaw)) {
        leadDays = leadDaysRaw;
      }
      const leadHours = leadDays * 24;

      let maxDependencyFinish = 0;
      for (const depId of task.dependencies) {
        const depFinish = earliestFinish.get(depId);
        const safeDepFinish = typeof depFinish === 'number' ? depFinish : 0;
        const candidate = safeDepFinish + leadHours;
        maxDependencyFinish = Math.max(maxDependencyFinish, candidate);
      }
      
      earliestStart.set(task.id, maxDependencyFinish);
      earliestFinish.set(task.id, maxDependencyFinish + task.estimatedHours);
    }
    
    const latestStart = new Map<string, number>();
    const latestFinish = new Map<string, number>();
    const finishValues = Array.from(earliestFinish.values());
    const projectEnd = finishValues.length > 0 ? Math.max(...finishValues) : 0;
    
    for (const task of tasks) {
      latestFinish.set(task.id, projectEnd);
    }
    
    for (let i = tasks.length - 1; i >= 0; i--) {
      const task = tasks[i];
      const scheduled = scheduledMap.get(task.id);
      if (!scheduled || scheduled.status !== 'confirmed') continue;
      
      let minLatestFinish = projectEnd;
      for (const otherTask of tasks) {
        if (otherTask.dependencies.includes(task.id)) {
          const dependentLatestStart = latestStart.get(otherTask.id);
          const safeDependentLatestStart = typeof dependentLatestStart === 'number' ? dependentLatestStart : projectEnd;

          const leadDaysRaw = otherTask.materialLeadTimeDays;
          let leadDays = 0;
          if (typeof leadDaysRaw === 'number' && !Number.isNaN(leadDaysRaw)) {
            leadDays = leadDaysRaw;
          }
          const leadHours = leadDays * 24;
          const candidateLatestFinish = safeDependentLatestStart - leadHours;
          minLatestFinish = Math.min(minLatestFinish, candidateLatestFinish);
        }
      }
      
      latestFinish.set(task.id, minLatestFinish);
      latestStart.set(task.id, minLatestFinish - task.estimatedHours);
    }
    
    const criticalPath: string[] = [];
    const slackTimes: Record<string, number> = {};
    
    for (const task of tasks) {
      const es = earliestStart.get(task.id) || 0;
      const ls = latestStart.get(task.id) || 0;
      const slack = ls - es;
      
      slackTimes[task.id] = slack;
      
      if (Math.abs(slack) < 0.1) {
        criticalPath.push(task.id);
      }
    }

    return { criticalPath, slackTimes };
  }

  private generateRemediations(
    core: SchedulingResult,
    inputs: SchedulingInputs
  ): RemediationSuggestion[] {
    const goal = inputs.targetCompletionDate;
    const riskDays = inputs.riskContingencyDays ?? 0;
    const finish = plannedFinishOf(core.scheduledTasks);
    const hasConflicts = core.scheduledTasks.some((st) => st.status === 'conflict');

    if (meetsGoal(finish, goal, riskDays, hasConflicts)) {
      return [];
    }

    const candidates: RemediationSuggestion[] = [];
    const baselineFinishMs = finish?.getTime() ?? Number.POSITIVE_INFINITY;
    const improvements: RemediationSuggestion[] = [];

    const recordImprovement = (
      type: RemediationSuggestion['type'],
      descriptionPrefix: string,
      payload: RemediationPayload,
      modifiedInputs: SchedulingInputs,
      feasibilityScore: number
    ) => {
      const preview = this.computeScheduleCore(modifiedInputs);
      const previewFinish = plannedFinishOf(preview.scheduledTasks);
      const previewConflicts = preview.scheduledTasks.some((st) => st.status === 'conflict');
      const baseConflicts = core.scheduledTasks.filter((st) => st.status === 'conflict').length;
      if (previewFinish == null) return;

      const timeSavedHours =
        Number.isFinite(baselineFinishMs)
          ? Math.max(0, (baselineFinishMs - previewFinish.getTime()) / MS_PER_HOUR)
          : 0;
      const improved =
        meetsGoal(previewFinish, goal, riskDays, previewConflicts) ||
        preview.scheduledTasks.filter((st) => st.status === 'conflict').length < baseConflicts ||
        (Number.isFinite(baselineFinishMs) && previewFinish.getTime() < baselineFinishMs - MS_PER_HOUR);

      if (!improved) return;

      const suggestion: RemediationSuggestion = {
        type,
        description: meetsGoal(previewFinish, goal, riskDays, previewConflicts)
          ? `${descriptionPrefix} → finish ${formatShortDate(previewFinish)}`
          : `${descriptionPrefix} → finish ${formatShortDate(previewFinish)} (closer to goal)`,
        impact: {
          timeSaved: Math.round(timeSavedHours * 10) / 10,
          feasibilityScore: meetsGoal(previewFinish, goal, riskDays, previewConflicts)
            ? feasibilityScore
            : feasibilityScore * 0.5,
          projectedFinishDate: previewFinish.toISOString(),
        },
        preview,
        payload,
      };

      if (meetsGoal(previewFinish, goal, riskDays, previewConflicts)) {
        candidates.push(suggestion);
      } else {
        improvements.push(suggestion);
      }
    };

    // 1) Increase weekly hours
    for (const extra of [2, 4, 8, 12, 16]) {
      const modifiedWorkers = this.workersWithExtraHoursPerWeek(inputs.workers, extra);
      recordImprovement(
        'increase_hours',
        `Add ${extra} hours/week`,
        { extraHoursPerWeek: extra },
        { ...inputs, workers: modifiedWorkers },
        extra <= 2 ? 0.95 : extra <= 4 ? 0.9 : extra <= 8 ? 0.8 : 0.7
      );
    }

    const eveningsAlreadyOn = inputs.workers.every((worker) => worker.weekdaysAfterFivePm === true);

    // 2) Evenings + weekends style expansion
    if (!eveningsAlreadyOn) {
      const modifiedWorkers = this.workersWithEveningsAndWeekends(inputs.workers);
      const siteConstraints = {
        ...inputs.siteConstraints,
        weekendsOnly: false,
        allowNightWork: true,
      };
      recordImprovement(
        'add_evenings_weekends',
        'Add weekday evenings and keep weekends',
        {
          weekendsOnly: false,
          weekdaysAfterFivePm: true,
          workingHours: { start: '09:00', end: '21:00' },
          allowNightWork: true,
        },
        { ...inputs, workers: modifiedWorkers, siteConstraints },
        0.78
      );

      // Evenings expansion plus extra weekly hours
      for (const extra of [4, 8]) {
        const boosted = this.workersWithExtraHoursPerWeek(modifiedWorkers, extra);
        recordImprovement(
          'increase_hours',
          `Weekday evenings/weekends + ${extra} hours/week`,
          {
            extraHoursPerWeek: extra,
            weekendsOnly: false,
            weekdaysAfterFivePm: true,
            workingHours: { start: '09:00', end: '21:00' },
            allowNightWork: true,
          },
          { ...inputs, workers: boosted, siteConstraints },
          0.72
        );
      }
    }

    // 3) Allow night work only (extend existing slots later)
    if (!inputs.siteConstraints.allowNightWork && !eveningsAlreadyOn) {
      const modifiedWorkers = this.workersWithExtendedEvenings(inputs.workers, 3);
      recordImprovement(
        'allow_night_work',
        'Allow evening work (+3 hours/day)',
        {
          allowNightWork: true,
          extraHoursPerWeek: 15,
        },
        {
          ...inputs,
          workers: modifiedWorkers,
          siteConstraints: { ...inputs.siteConstraints, allowNightWork: true },
        },
        0.65
      );
    }

    // 4) Add helper (clone primary worker availability as helper)
    if (!inputs.workers.some((w) => w.type === 'helper')) {
      const helper = this.clonePrimaryAsHelper(inputs.workers);
      if (helper) {
        recordImprovement(
          'add_helper',
          'Add a helper with matching availability',
          {},
          {
            ...inputs,
            workers: [...inputs.workers, helper],
            preferHelpers: true,
          },
          0.7
        );
      }
    }

    // 5) Extend goal toward latest acceptable (or +14 days) - last resort
    {
      const dropDead = inputs.dropDeadDate;
      let newGoal = new Date(goal);
      if (dropDead && dropDead > goal) {
        newGoal = new Date(dropDead);
      } else {
        newGoal.setDate(newGoal.getDate() + 14);
      }
      // If still over, push goal to planned finish when known
      if (finish && finish > newGoal) {
        newGoal = new Date(finish);
      }
      const extendDays = Math.max(
        1,
        Math.ceil((newGoal.getTime() - goal.getTime()) / MS_PER_DAY)
      );
      const modifiedInputs: SchedulingInputs = {
        ...inputs,
        targetCompletionDate: newGoal,
        dropDeadDate: inputs.dropDeadDate && inputs.dropDeadDate > newGoal
          ? inputs.dropDeadDate
          : newGoal,
      };
      recordImprovement(
        'extend_date',
        `Move goal to ${formatShortDate(newGoal)}`,
        {
          extendGoalDays: extendDays,
          newGoalDate: toDateInputValue(newGoal),
        },
        modifiedInputs,
        0.55
      );
    }

    const meetingGoal = candidates
      .sort((a, b) => b.impact.feasibilityScore - a.impact.feasibilityScore);
    if (meetingGoal.length > 0) {
      return meetingGoal.slice(0, 3);
    }

    // No full goal hit - offer the strongest improvements
    return improvements
      .sort((a, b) => b.impact.timeSaved - a.impact.timeSaved || b.impact.feasibilityScore - a.impact.feasibilityScore)
      .slice(0, 3);
  }

  private workersWithExtraHoursPerWeek(workers: Worker[], extraHoursPerWeek: number): Worker[] {
    return workers.map((worker) => {
      const daysPerWeek = worker.weekendsOnly ? 2 : worker.weekdaysAfterFivePm ? 7 : 5;
      const extraPerDay = extraHoursPerWeek / Math.max(1, daysPerWeek);

      const newEnd = worker.workingHours
        ? addHoursToTime(worker.workingHours.end, extraPerDay)
        : addHoursToTime('17:00', extraPerDay);

      return {
        ...worker,
        workingHours: {
          start: worker.workingHours?.start ?? '09:00',
          end: newEnd,
        },
        maxTotalHours: (worker.maxTotalHours ?? 8 * daysPerWeek) + extraHoursPerWeek,
        availability: worker.availability.map((slot) => {
          if (!slot.isAvailable) return slot;
          const extendedEnd = new Date(slot.end.getTime() + extraPerDay * MS_PER_HOUR);
          // Keep within same calendar day
          const dayCap = new Date(slot.start);
          dayCap.setHours(22, 0, 0, 0);
          return {
            ...slot,
            end: extendedEnd > dayCap ? dayCap : extendedEnd,
          };
        }),
      };
    });
  }

  private workersWithExtendedEvenings(workers: Worker[], extraHoursPerDay: number): Worker[] {
    return workers.map((worker) => ({
      ...worker,
      weekdaysAfterFivePm: true,
      workingHours: {
        start: worker.workingHours?.start ?? '09:00',
        end: addHoursToTime(worker.workingHours?.end ?? '17:00', extraHoursPerDay),
      },
      availability: worker.availability.map((slot) => {
        if (!slot.isAvailable) return slot;
        const extendedEnd = new Date(slot.end.getTime() + extraHoursPerDay * MS_PER_HOUR);
        const dayCap = new Date(slot.start);
        dayCap.setHours(22, 0, 0, 0);
        return {
          ...slot,
          end: extendedEnd > dayCap ? dayCap : extendedEnd,
        };
      }),
    }));
  }

  private workersWithEveningsAndWeekends(workers: Worker[]): Worker[] {
    return workers.map((worker) => {
      const byDay = new Map<string, TimeSlot>();
      for (const slot of worker.availability) {
        if (!slot.isAvailable) continue;
        byDay.set(slot.start.toDateString(), slot);
      }

      const expanded: TimeSlot[] = [];
      const rangeStarts = worker.availability.map((s) => s.start.getTime());
      const rangeEnds = worker.availability.map((s) => s.end.getTime());
      if (rangeStarts.length === 0) {
        return {
          ...worker,
          weekendsOnly: false,
          weekdaysAfterFivePm: true,
          workingHours: { start: '17:00', end: '21:00' },
        };
      }

      const minT = Math.min(...rangeStarts);
      const maxT = Math.max(...rangeEnds);
      const cursor = new Date(minT);
      cursor.setHours(0, 0, 0, 0);
      const end = new Date(maxT);
      end.setHours(0, 0, 0, 0);

      while (cursor <= end) {
        const key = cursor.toDateString();
        const day = cursor.getDay();
        const isWeekend = day === 0 || day === 6;
        const existing = byDay.get(key);

        if (isWeekend) {
          const start = new Date(cursor);
          start.setHours(9, 0, 0, 0);
          const weekendEnd = new Date(cursor);
          weekendEnd.setHours(17, 0, 0, 0);
          expanded.push({
            start,
            end: weekendEnd,
            workerId: worker.id,
            isAvailable: true,
          });
        } else if (existing) {
          const start = new Date(existing.start);
          // Prefer evenings window if currently daytime-only
          const endSlot = new Date(existing.end);
          if (endSlot.getHours() < 21) {
            endSlot.setHours(21, 0, 0, 0);
          }
          // Also keep morning if they had daytime; merge to a longer day when possible
          if (start.getHours() > 9) {
            start.setHours(9, 0, 0, 0);
          }
          expanded.push({
            start,
            end: endSlot,
            workerId: worker.id,
            isAvailable: true,
          });
        } else {
          // Weekday with no slot - unlock a full workable day (not only a short evening)
          const start = new Date(cursor);
          start.setHours(9, 0, 0, 0);
          const dayEnd = new Date(cursor);
          dayEnd.setHours(21, 0, 0, 0);
          expanded.push({
            start,
            end: dayEnd,
            workerId: worker.id,
            isAvailable: true,
          });
        }

        cursor.setDate(cursor.getDate() + 1);
      }

      return {
        ...worker,
        weekendsOnly: false,
        weekdaysAfterFivePm: true,
        workingHours: { start: '09:00', end: '21:00' },
        availability: expanded,
      };
    });
  }

  private clonePrimaryAsHelper(workers: Worker[]): Worker | null {
    const primary = workers.find((w) => w.type === 'owner') ?? workers[0];
    if (!primary) return null;
    return {
      ...primary,
      id: `${primary.id}-helper`,
      name: `${primary.name || 'Helper'} (helper)`,
      type: 'helper',
      availability: primary.availability.map((s) => ({
        ...s,
        workerId: `${primary.id}-helper`,
        start: new Date(s.start),
        end: new Date(s.end),
      })),
    };
  }

  private detectWarnings(scheduledTasks: ScheduledTask[], inputs: SchedulingInputs): string[] {
    const warnings: string[] = [];
    const conflictCount = scheduledTasks.filter(st => st.status === 'conflict').length;
    if (conflictCount > 0) {
      warnings.push(`${conflictCount} tasks cannot be scheduled within the latest acceptable date`);
    }

    const finish = plannedFinishOf(scheduledTasks);
    const riskDays = inputs.riskContingencyDays ?? 0;
    if (finish && !meetsGoal(finish, inputs.targetCompletionDate, riskDays, false)) {
      const withRisk = new Date(finish.getTime() + riskDays * MS_PER_DAY);
      if (riskDays > 0) {
        warnings.push(
          `Planned finish ${formatShortDate(finish)} (with ${riskDays}d risk contingency → ${formatShortDate(withRisk)}) misses goal ${formatShortDate(inputs.targetCompletionDate)}`
        );
      } else {
        warnings.push(
          `Planned finish ${formatShortDate(finish)} misses goal ${formatShortDate(inputs.targetCompletionDate)}`
        );
      }
    }

    const nightWork = scheduledTasks.some(st => {
      if (st.status !== 'confirmed') return false;
      const hour = st.startTime.getHours();
      return hour < 7 || hour > 22;
    });
    
    if (nightWork) {
      warnings.push('Schedule includes evening/early morning work');
    }

    return warnings;
  }

  private calculateTotalDuration(scheduledTasks: ScheduledTask[]): number {
    if (scheduledTasks.length === 0) return 0;
    
    const confirmedTasks = scheduledTasks.filter(st => st.status === 'confirmed');
    if (confirmedTasks.length === 0) return 0;

    const startTime = Math.min(...confirmedTasks.map(st => st.startTime.getTime()));
    const endTime = Math.max(...confirmedTasks.map(st => st.endTime.getTime()));
    
    return (endTime - startTime) / MS_PER_HOUR;
  }

  private getRequiredWorkerType(task: Task, inputs: SchedulingInputs): 'owner' | 'helper' {
    if (inputs.preferHelpers && inputs.workers.some(w => w.type === 'helper')) {
      return 'helper';
    }
    return 'owner';
  }

  private isWorkingDay(date: Date, constraints: { weekendsOnly?: boolean }): boolean {
    const dayOfWeek = date.getDay();
    
    if (constraints.weekendsOnly) {
      return dayOfWeek === 0 || dayOfWeek === 6;
    }
    
    return dayOfWeek >= 1 && dayOfWeek <= 5;
  }

  private respectsSiteConstraints(
    task: Task,
    slot: TimeSlot,
    constraints: SchedulingInputs['siteConstraints']
  ): boolean {
    if (task.tags.includes('noisy') && constraints.noiseCurfew) {
      const hour = slot.start.getHours();
      const curfewHour = parseInt(constraints.noiseCurfew.split(':')[0]);
      if (hour >= curfewHour) return false;
    }

    if (!constraints.allowNightWork) {
      const hour = slot.start.getHours();
      if (hour < 7 || hour > 22) return false;
    }

    return true;
  }

  private calculateAppliedBuffer(task: Task): number {
    const confidence = task.confidence ?? 0.7;
    
    for (const [range, buffer] of Object.entries(this.heuristics.bufferMapping)) {
      const [min, max] = range.split('-').map(parseFloat);
      if (confidence >= min && confidence <= max) {
        return buffer * 100;
      }
    }
    
    return 0;
  }

  simulateChange(inputs: SchedulingInputs, changes: Partial<SchedulingInputs>): SchedulingResult {
    const modifiedInputs = { ...inputs, ...changes };
    return this.computeSchedule(modifiedInputs);
  }

  commitSchedule(_result: SchedulingResult): void {
  }
}

export const schedulingEngine = new SchedulingEngine();

/** Public helper for UI: planned finish from a result. */
export function getScheduledFinishDate(result: SchedulingResult): Date | null {
  return plannedFinishOf(result.scheduledTasks);
}

export function scheduleMeetsGoal(
  result: SchedulingResult,
  goal: Date,
  riskContingencyDays = 0
): boolean {
  const finish = plannedFinishOf(result.scheduledTasks);
  const hasConflicts = result.scheduledTasks.some((st) => st.status === 'conflict');
  return meetsGoal(finish, goal, riskContingencyDays, hasConflicts);
}
