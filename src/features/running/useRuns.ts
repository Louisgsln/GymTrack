import { useMemo } from 'react';
import { readRunRecord } from '../../services/runRecord';
import type { ActivityEntry } from '../../types/healthProgress';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useProgramWeek } from '../../hooks/usePrograms';
import type { HealthProgressServices } from '../../services/healthProgress';
import { getUserProfile } from '../../services/onboarding';
import {
  changeSchedule,
  readRuns,
  readSchedule,
  type ScheduleChange,
} from '../../services/running';
import { useTrainingInterest } from '../../store/preferences';
import { getWeekDates } from '../nutrition/diaryOperations';
import { weekdayForDate } from '../programs/week';
import { weeklyTemplates } from './runPlan';

export function useRunUnit(
  { ownerId, repo }: HealthProgressServices,
  enabled = true,
) {
  return useQuery({
    queryKey: ['run-unit', ownerId],
    queryFn: async () =>
      (await getUserProfile(repo, ownerId))?.distanceUnit ?? 'km',
    enabled,
  });
}

export function useRunRecord(
  health: HealthProgressServices,
  entry?: ActivityEntry,
) {
  return useQuery({
    queryKey: [
      'progress',
      health.ownerId,
      'activity',
      'route',
      entry?.id,
      entry?.revision,
    ],
    queryFn: () => (entry ? readRunRecord(health.repo, entry) : null),
    enabled: !!entry?.distanceMeters || entry?.source === 'GARMIN',
    gcTime: 0,
  }).data;
}

export function useRunHistory(
  health: HealthProgressServices,
  enabled = true,
  refetchOnMount?: boolean | 'always',
) {
  const { ownerId, repo } = health;
  const runs = useQuery({
    queryKey: ['progress', ownerId, 'activity', 'runs'],
    queryFn: () => readRuns(repo),
    enabled,
    ...(refetchOnMount !== undefined ? { refetchOnMount } : {}),
  });
  const unit = useRunUnit(health, enabled);
  return { runs, unit };
}

function useRunSchedule(
  health: HealthProgressServices,
  enabled = true,
  refetchOnMount?: boolean | 'always',
) {
  const scheduleKey = ['run-schedule', health.ownerId] as const;
  const schedule = useQuery({
    queryKey: scheduleKey,
    queryFn: () => readSchedule(health.repo),
    enabled,
    ...(refetchOnMount !== undefined ? { refetchOnMount } : {}),
  });
  return { scheduleKey, schedule };
}

export function useRunPlanning(health: HealthProgressServices, enabled = true) {
  const history = useRunHistory(health, enabled);
  const planning = useRunSchedule(health, enabled);
  return { ...history, ...planning };
}

// Both libraries edit the same templates and weekly assignments.
export function useRunSessions(
  health: HealthProgressServices,
  anchor: string,
  enabled = true,
  refetchOnMount?: boolean | 'always',
) {
  const client = useQueryClient();
  const mixed = useTrainingInterest() === 'both';
  const { data: week } = useProgramWeek(enabled && mixed);
  const { schedule, scheduleKey } = useRunSchedule(
    health,
    enabled,
    refetchOnMount,
  );
  const strength = useMemo(() => {
    const map = new Map<number, string>();
    if (enabled && mixed) {
      for (const entry of week ?? [])
        for (const day of entry.weekdays)
          map.set(
            day,
            [map.get(day), entry.routine.name].filter(Boolean).join(' · '),
          );
    }
    return map;
  }, [week, mixed, enabled]);
  const days = useMemo(
    () =>
      getWeekDates(anchor).map((date) => ({
        date,
        selected:
          enabled && schedule.data ? weeklyTemplates(schedule.data, date) : [],
        strength: strength.get(weekdayForDate(date)),
      })),
    [anchor, enabled, schedule.data, strength],
  );
  async function save(change: ScheduleChange) {
    const updated = await changeSchedule(health.repo, change);
    client.setQueryData(scheduleKey, updated);
    void client.invalidateQueries({ queryKey: ['today', health.ownerId] });
    // Newly saved templates are inserted first within the transaction.
    return change.action === 'template' && !change.id
      ? updated.templates[0]
      : undefined;
  }
  async function assign(
    date: string,
    templateId: string | null,
    selected = true,
  ) {
    await save(
      selected || !templateId
        ? { action: 'assign', date, templateId }
        : { action: 'unassign', date, templateId },
    );
  }
  return { schedule, scheduleKey, strength, days, save, assign };
}
