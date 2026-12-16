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
export function useProgramWeek(enabled = true) {
  const { programs } = useServices();
  return {
    programs,
    ...useQuery({
      queryKey: ['programs', 'week'],
      enabled,
      queryFn: () => programs.week(),
    }),
  };
}

export function useScheduleLabels(by: 'routine' | 'item') {
  return useScheduleOverview(by).labels;
}

export function useScheduleOverview(by: 'routine' | 'item') {
  const { data } = useProgramWeek();
  const locale = usePreferences((s) => s.locale);
  return useMemo(() => {
    const labels = new Map<string, string>();
    const days = new Map<number, string>();
    for (const row of data ?? []) {
      for (const day of row.weekdays) days.set(day, row[by].id);
    }
    const week = shortWeekdays(locale).map((name, index) => {
      const id = days.get(index + 1);
      if (id)
        labels.set(id, [labels.get(id), name].filter(Boolean).join(' · '));
      return { name, planned: !!id };
    });
    return { labels, week };
  }, [by, data, locale]);
}
