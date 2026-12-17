import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { SectionTitle } from '../../components/mobile';
import { tToday } from '../../i18n/today';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { weekdayForDate } from '../programs/week';
import { PlanningLink } from '../routines/PlanningLink';
import { useProgramWeek } from '../../hooks/usePrograms';
import { SportShortcuts } from './SportShortcuts';
import { MixedWeek } from './MixedWeek';
import type { HistoryData } from '../history/HistoryWorkout';
import { TrainingHistory } from './TrainingHistory';
import { DomainError, reportError } from '../../utils/errors';

export function TrainingHome({
  data,
  pending,
  onStart,
}: {
  data: HistoryData;
  pending: boolean;
  onStart: () => void;
}) {
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const queryClient = useQueryClient();
  const { programs } = useServices();
  const { history } = data;
  const { resolvedToday } = useDiaryDates();
  const todayWeekday = weekdayForDate(resolvedToday);
  const [starting, setStarting] = useState(false);
  const { width, fontScale } = useWindowDimensions();
  const twoColumns = width >= 340 * Math.max(1, fontScale);

  const mixed = useTrainingInterest() === 'both';
  const { data: week = [] } = useProgramWeek();
  const busy = pending || starting;

  const startScheduledToday = async (entryId: string) => {
    if (busy) return;
    setStarting(true);
    try {
      await programs.startScheduled(todayWeekday, entryId);
      await queryClient.invalidateQueries({ queryKey: ['training'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
    } catch (cause) {
      if (cause instanceof DomainError && cause.code === 'WORKOUT_ACTIVE') {
        await queryClient.invalidateQueries({ queryKey: ['training'] });
        await queryClient.invalidateQueries({ queryKey: ['today'] });
        return;
      }
      if (cause instanceof DomainError && cause.code === 'EMPTY_ROUTINE') {
        Alert?.alert?.(t('routineEmpty'));
        return;
      }
      if (cause instanceof DomainError && cause.code === 'CONFLICT') {
        await queryClient.invalidateQueries({ queryKey: ['programs', 'week'] });
        await queryClient.invalidateQueries({ queryKey: ['today'] });
        Alert?.alert?.(tToday(locale, 'today.training.changed'));
        return;
      }
      reportError('training-home-start-scheduled', cause);
      Alert?.alert?.(t('error'));
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      <MixedWeek
        today={resolvedToday}
        history={history}
        week={week}
        includeRuns={mixed}
        busy={busy}
        onStartScheduled={startScheduledToday}
      />
      <View testID="training-organization" style={s.organization}>
        <SectionTitle>
          {tMineral(locale, 'mineral.train.sectionPreparation')}
        </SectionTitle>
        <View style={[s.planning, twoColumns && s.columns]}>
          <PlanningLink
            tile={twoColumns}
            onPress={() => router.navigate('/plan')}
          />
          <PlanningLink
            program
            tile={twoColumns}
            onPress={() => router.navigate('/plan/programs')}
          />
        </View>
        <SportShortcuts
          locale={locale}
          busy={busy}
          onStart={onStart}
          onRunning={mixed ? () => router.navigate('/running') : undefined}
        />
      </View>
      <TrainingHistory data={data} mixed={mixed} today={resolvedToday} />
    </>
  );
}

const s = StyleSheet.create({
  organization: { gap: 10 },
  planning: { gap: 10 },
  columns: { flexDirection: 'row' },
});
