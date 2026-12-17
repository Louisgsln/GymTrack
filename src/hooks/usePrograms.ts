import { useMemo } from 'react';
import { shortWeekdays } from '../features/programs/week';
import { usePreferences } from '../store/preferences';
import { useQuery } from '@tanstack/react-query';
import { useServices } from '../providers/AppProvider';
export function usePrograms() {
  const { programs } = useServices();
  return {
    programs,
    ...useQuery({ queryKey: ['programs'], queryFn: () => programs.list() }),
  };
}
export function useProgram(id: string) {
  const { programs } = useServices();
  return {
    programs,
    ...useQuery({
      queryKey: ['programs', id],
      queryFn: () => programs.detail(id),
    }),
  };
}
export type ProgramWeekOptions = {
  enabled?: boolean;
  programId?: string | null;
  allPrograms?: boolean;
};

export function useProgramWeek(
  enabledOrOptions: boolean | ProgramWeekOptions = true,
) {
  const { programs } = useServices();
  const options: ProgramWeekOptions =
    typeof enabledOrOptions === 'boolean'
      ? { enabled: enabledOrOptions }
      : enabledOrOptions;
  const enabled = options.enabled ?? true;
  const scope = options.allPrograms
    ? 'all'
    : options.programId !== undefined
      ? (options.programId ?? 'active')
      : 'active';
  const weekOptions = options.allPrograms
    ? { allPrograms: true }
    : options.programId !== undefined
      ? { programId: options.programId }
      : undefined;
  return {
    programs,
    ...useQuery({
      queryKey: ['programs', 'week', scope],
      enabled,
      queryFn: () => programs.week(undefined, weekOptions),
    }),
  };
}

export function useScheduleLabels(
  by: 'routine' | 'item',
  options?: Omit<ProgramWeekOptions, 'enabled'>,
) {
  return useScheduleOverview(by, options).labels;
}

export function useScheduleOverview(
  by: 'routine' | 'item',
  options?: Omit<ProgramWeekOptions, 'enabled'>,
) {
  const { data } = useProgramWeek(options ?? true);
  const locale = usePreferences((s) => s.locale);
  return useMemo(() => {
    const labels = new Map<string, string>();
    const days = new Map<number, string[]>();
    for (const row of data ?? []) {
      for (const day of row.weekdays) {
        const ids = days.get(day) ?? [];
        ids.push(row[by].id);
        days.set(day, ids);
      }
    }
    const week = shortWeekdays(locale).map((name, index) => {
      const ids = days.get(index + 1) ?? [];
      // Repeated occurrences count separately but share a single weekday label.
      for (const id of new Set(ids))
        labels.set(id, [labels.get(id), name].filter(Boolean).join(' · '));
      return { name, strength: ids.length };
    });
    return { labels, week };
  }, [by, data, locale]);
}
